import time
import logging
import os
import queue
import re
import sqlite3
import sys
import threading
import types
from collections import OrderedDict
from typing import List, Tuple, Optional, Dict, Callable
from app.config import settings


def _get_effective_cpu_count() -> int:
    """Reads container cgroup CPU quota (v2/v1) so we don't oversubscribe threads."""
    host_cpus = os.cpu_count() or 4
    try:
        # cgroup v2: /sys/fs/cgroup/cpu.max -> "<quota> <period>"
        if os.path.exists("/sys/fs/cgroup/cpu.max"):
            with open("/sys/fs/cgroup/cpu.max", "r") as f:
                parts = f.read().strip().split()
                if len(parts) == 2 and parts[0] != "max":
                    quota, period = int(parts[0]), int(parts[1])
                    if period > 0 and quota > 0:
                        return max(1, min(host_cpus, quota // period or 1))
        # cgroup v1
        q_path = "/sys/fs/cgroup/cpu/cpu.cfs_quota_us"
        p_path = "/sys/fs/cgroup/cpu/cpu.cfs_period_us"
        if os.path.exists(q_path) and os.path.exists(p_path):
            with open(q_path, "r") as fq, open(p_path, "r") as fp:
                quota, period = int(fq.read().strip()), int(fp.read().strip())
                if quota > 0 and period > 0:
                    return max(1, min(host_cpus, quota // period or 1))
    except Exception:
        pass
    return host_cpus

# Backward compatibility shim for IndicTrans2 remote code referencing deprecated transformers.onnx
if "transformers.onnx" not in sys.modules or "transformers.onnx.utils" not in sys.modules:
    try:
        import transformers
        import transformers.onnx  # type: ignore
        import transformers.onnx.utils  # type: ignore
    except (ImportError, ModuleNotFoundError, AttributeError):
        try:
            import transformers
        except ImportError:
            transformers = None
        onnx_shim = types.ModuleType("transformers.onnx")
        onnx_utils_shim = types.ModuleType("transformers.onnx.utils")
        class DummyOnnxConfig:
            pass
        class DummyOnnxSeq2SeqConfigWithPast(DummyOnnxConfig):
            pass
        onnx_shim.OnnxConfig = DummyOnnxConfig  # type: ignore
        onnx_shim.OnnxConfigWithPast = DummyOnnxConfig  # type: ignore
        onnx_shim.OnnxSeq2SeqConfigWithPast = DummyOnnxSeq2SeqConfigWithPast  # type: ignore
        onnx_shim.__path__ = []
        onnx_shim.utils = onnx_utils_shim
        if transformers:
            transformers.onnx = onnx_shim
        sys.modules["transformers.onnx"] = onnx_shim
        sys.modules["transformers.onnx.utils"] = onnx_utils_shim

logger = logging.getLogger("IndicTransEngine")
logging.basicConfig(level=logging.INFO)

class IndicTransEngine:
    _instance: Optional["IndicTransEngine"] = None

    def __init__(self):
        self.models = {}
        self.tokenizers = {}
        self.ct2_translators = {}
        self.processor = None
        self._cache: OrderedDict[Tuple[str, str, str], str] = OrderedDict()
        self._cache_lock = threading.Lock()
        self._infer_lock = threading.Lock()
        self._warmed_up = False
        self._max_cache_size = 10000
        self._db_conn: Optional[sqlite3.Connection] = None
        self._db_write_queue: "queue.Queue[Tuple[str, str, List[Tuple[str, str]]]]" = queue.Queue(maxsize=512)
        self._init_disk_cache()
        self._init_processor()

    def _init_disk_cache(self):
        try:
            db_path = settings.CACHE_DB_PATH
            db_dir = os.path.dirname(db_path)
            if db_dir and not os.path.exists(db_dir):
                os.makedirs(db_dir, exist_ok=True)
            conn = sqlite3.connect(db_path, check_same_thread=False, timeout=5.0)
            conn.execute("PRAGMA journal_mode=WAL;")
            conn.execute("PRAGMA synchronous=NORMAL;")
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS translations (
                    src_lang TEXT NOT NULL,
                    tgt_lang TEXT NOT NULL,
                    src_text TEXT NOT NULL,
                    tgt_text TEXT NOT NULL,
                    PRIMARY KEY (src_lang, tgt_lang, src_text)
                )
                """
            )
            conn.commit()
            self._db_conn = conn
            threading.Thread(target=self._disk_cache_writer_loop, daemon=True).start()
            logger.info(f"Persistent SQLite translation cache ready at {db_path}")
        except Exception as e:
            logger.warning(f"Persistent SQLite cache disabled: {e}")
            self._db_conn = None

    def _disk_cache_writer_loop(self):
        while True:
            try:
                src_lang, tgt_lang, pairs = self._db_write_queue.get()
                if self._db_conn and pairs:
                    self._db_conn.executemany(
                        "INSERT OR REPLACE INTO translations (src_lang, tgt_lang, src_text, tgt_text) VALUES (?, ?, ?, ?)",
                        [(src_lang, tgt_lang, s, t) for s, t in pairs],
                    )
                    self._db_conn.commit()
            except Exception:
                pass

    def _lookup_disk_cache(self, src_lang: str, tgt_lang: str, texts: List[str]) -> Dict[str, str]:
        if not self._db_conn or not texts:
            return {}
        found: Dict[str, str] = {}
        try:
            cur = self._db_conn.cursor()
            chunk_size = 200
            for i in range(0, len(texts), chunk_size):
                batch = texts[i : i + chunk_size]
                placeholders = ",".join("?" for _ in batch)
                rows = cur.execute(
                    f"SELECT src_text, tgt_text FROM translations WHERE src_lang = ? AND tgt_lang = ? AND src_text IN ({placeholders})",
                    [src_lang, tgt_lang, *batch],
                ).fetchall()
                for s_txt, t_txt in rows:
                    found[s_txt] = t_txt
        except Exception:
            pass
        return found

    def _save_disk_cache(self, src_lang: str, tgt_lang: str, pairs: List[Tuple[str, str]]):
        if not self._db_conn or not pairs:
            return
        try:
            self._db_write_queue.put_nowait((src_lang, tgt_lang, pairs))
        except queue.Full:
            pass

    @classmethod
    def get_instance(cls) -> "IndicTransEngine":
        if cls._instance is None:
            cls._instance = IndicTransEngine()
        return cls._instance

    def _init_processor(self):
        try:
            from IndicTransToolkit.processor import IndicProcessor  # type: ignore
            self.processor = IndicProcessor(inference=True)
            logger.info("Successfully initialized IndicTransToolkit.IndicProcessor.")
        except ImportError:
            logger.warning(
                "IndicTransToolkit not found in environment. Using fallback text normalizer. "
                "Install via: pip install git+https://github.com/VarunGumma/IndicTransToolkit.git"
            )
            self.processor = None

    def _get_direction_model_name(self, src_lang: str, tgt_lang: str) -> Tuple[str, str]:
        """Determines the IndicTrans2 model checkpoint (English to Indian languages only)."""
        is_src_en = src_lang == "eng_Latn"
        is_tgt_en = tgt_lang == "eng_Latn"

        if not is_src_en or is_tgt_en:
            raise ValueError(
                f"Unsupported translation direction '{src_lang}' -> '{tgt_lang}'. "
                "Only English ('eng_Latn') to Indian languages is enabled."
            )

        direction = "en-indic"
        model_name = settings.MODEL_EN_INDIC_DISTILLED if settings.USE_DISTILLED else settings.MODEL_EN_INDIC
        return direction, model_name

    def load_model(self, direction: str, model_name: str):
        """Loads and caches the model and tokenizer for a specific translation direction."""
        if direction in self.models:
            return self.models[direction], self.tokenizers[direction]

        logger.info(f"Loading IndicTrans2 [{direction}] model: {model_name} on {settings.DEVICE}...")
        try:
            import torch  # type: ignore
            from transformers import AutoModelForSeq2SeqLM, AutoTokenizer  # type: ignore

            # Derive threads from cgroup quota so containers don't oversubscribe CPU cores
            eff_cpus = _get_effective_cpu_count()
            torch_threads = max(1, min(8, eff_cpus))
            torch.set_num_threads(torch_threads)
            hf_token = settings.HF_TOKEN
            resolved_dtype = torch.float16 if settings.DEVICE == "cuda" else torch.float32

            try:
                tokenizer = AutoTokenizer.from_pretrained(
                    model_name, trust_remote_code=True, token=hf_token, local_files_only=True
                )
                model = AutoModelForSeq2SeqLM.from_pretrained(
                    model_name,
                    trust_remote_code=True,
                    torch_dtype=resolved_dtype,
                    low_cpu_mem_usage=True,
                    token=hf_token,
                    local_files_only=True,
                ).to(settings.DEVICE)
            except Exception:
                tokenizer = AutoTokenizer.from_pretrained(model_name, trust_remote_code=True, token=hf_token)
                model = AutoModelForSeq2SeqLM.from_pretrained(
                    model_name,
                    trust_remote_code=True,
                    torch_dtype=resolved_dtype,
                    low_cpu_mem_usage=True,
                    token=hf_token
                ).to(settings.DEVICE)

            model.eval()
            self.models[direction] = model
            self.tokenizers[direction] = tokenizer

            # Optional CTranslate2 INT8 (CPU) / FP16 (CUDA) accelerator
            if settings.USE_CTRANSLATE2 and settings.DEVICE in ("cpu", "cuda"):
                try:
                    import ctranslate2  # type: ignore
                    ct2_dir = os.path.join(settings.CTRANSLATE2_MODEL_DIR, direction)
                    compute_type = "float16" if settings.DEVICE == "cuda" else "int8"
                    if not os.path.exists(os.path.join(ct2_dir, "model.bin")):
                        os.makedirs(ct2_dir, exist_ok=True)
                        logger.info(f"Converting {model_name} to CTranslate2 ({compute_type}) at {ct2_dir}...")
                        converter = ctranslate2.converters.TransformersConverter(model_name, low_cpu_mem_usage=True)
                        converter.convert(ct2_dir, quantization=compute_type, force=True)
                    translator = ctranslate2.Translator(
                        ct2_dir,
                        device=settings.DEVICE,
                        compute_type=compute_type,
                        inter_threads=1 if settings.DEVICE == "cpu" else 2,
                        intra_threads=torch_threads,
                    )
                    self.ct2_translators[direction] = translator
                    logger.info(f"CTranslate2 ({compute_type}) active for [{direction}].")
                except Exception as ct2_err:
                    logger.info(f"CTranslate2 not active ({ct2_err}); using PyTorch backend.")

            logger.info(f"Model [{direction}] loaded successfully.")
            return model, tokenizer
        except Exception as e:
            logger.error(f"Failed to load model {model_name}: {e}")
            raise e

    def warmup(self):
        """Pre-loads the model and runs one tiny inference so cold-start JIT/paging completes before user requests."""
        if self._warmed_up:
            return
        try:
            t0 = time.time()
            self.translate_batch(["Hello"], src_lang="eng_Latn", tgt_lang="tam_Taml", batch_size=1)
            self._warmed_up = True
            logger.info(f"Startup model warmup completed in {time.time() - t0:.2f}s.")
        except Exception as e:
            logger.warning(f"Startup warmup skipped: {e}")

    def translate_batch(
        self,
        sentences: List[str],
        src_lang: str,
        tgt_lang: str,
        batch_size: int = 32,
        skip_split: bool = False,
        progress_cb: Optional[Callable[[int, int], None]] = None,
    ) -> List[str]:
        """Translates a list of sentences from src_lang to tgt_lang with caching and length-sorted batching."""
        if not sentences:
            return []

        if not skip_split:
            # Split long multi-sentence blocks at sentence boundaries so CPU NMT doesn't drift/truncate
            sent_split_re = re.compile(r'(?<=[.!?])\s+(?=[A-Z0-9"\'\(\[])')
            expanded_map: List[List[str]] = []
            flat_sentences: List[str] = []
            for raw_s in sentences:
                cleaned = re.sub(r'\s+', ' ', (raw_s or '')).strip()
                if len(cleaned.split()) >= 12:
                    parts = [p.strip() for p in sent_split_re.split(cleaned) if p.strip()]
                    if len(parts) > 1:
                        expanded_map.append(parts)
                        flat_sentences.extend(parts)
                        continue
                expanded_map.append([raw_s])
                flat_sentences.append(raw_s)

            if len(flat_sentences) > len(sentences):
                flat_results = self.translate_batch(
                    flat_sentences,
                    src_lang=src_lang,
                    tgt_lang=tgt_lang,
                    batch_size=batch_size,
                    skip_split=True,
                )
                rebuilt: List[str] = []
                cursor = 0
                for group in expanded_map:
                    cnt = len(group)
                    chunk_res = flat_results[cursor : cursor + cnt]
                    cursor += cnt
                    rebuilt.append(" ".join(x.strip() for x in chunk_res if x and x.strip()) if cnt > 1 else chunk_res[0])
                return rebuilt

        direction, model_name = self._get_direction_model_name(src_lang, tgt_lang)

        results: List[Optional[str]] = [None] * len(sentences)
        uncached_items: List[Tuple[int, str]] = []

        # 1. Serve cached translations immediately (without waiting on inference lock)
        with self._cache_lock:
            for idx, text in enumerate(sentences):
                key = (src_lang, tgt_lang, text)
                if key in self._cache:
                    self._cache.move_to_end(key)
                    results[idx] = self._cache[key]
                else:
                    uncached_items.append((idx, text))

        if not uncached_items:
            return [r or "" for r in results]

        # 1b. Check persistent SQLite cache for misses before acquiring inference lock
        disk_hits = self._lookup_disk_cache(src_lang, tgt_lang, [t for _, t in uncached_items])
        if disk_hits:
            remaining_uncached: List[Tuple[int, str]] = []
            with self._cache_lock:
                for idx, text in uncached_items:
                    if text in disk_hits:
                        trans_val = disk_hits[text]
                        results[idx] = trans_val
                        key = (src_lang, tgt_lang, text)
                        self._cache[key] = trans_val
                        self._cache.move_to_end(key)
                    else:
                        remaining_uncached.append((idx, text))
                while len(self._cache) > self._max_cache_size:
                    self._cache.popitem(last=False)
            uncached_items = remaining_uncached

        if not uncached_items:
            return [r or "" for r in results]

        import torch  # type: ignore

        # 2. Serialize model loading + CPU inference so concurrent requests don't thrash OpenMP threads
        with self._infer_lock:
            # Re-check cache in case another in-flight request just populated entries
            still_uncached: List[Tuple[int, str]] = []
            with self._cache_lock:
                for idx, text in uncached_items:
                    key = (src_lang, tgt_lang, text)
                    if key in self._cache:
                        self._cache.move_to_end(key)
                        results[idx] = self._cache[key]
                    else:
                        still_uncached.append((idx, text))

            if not still_uncached:
                return [r or "" for r in results]

            model, tokenizer = self.load_model(direction, model_name)

            # Sort uncached sentences by beam tier + length so short headings get high-accuracy beam search
            # without slowing down or padding beside long body paragraphs.
            def _beam_for_text(t: str) -> int:
                words = len(t.split())
                if words <= 12 and len(t) <= 90:
                    return max(1, settings.HEADING_BEAM_SIZE)
                if words <= 35:
                    return max(1, settings.BEAM_SIZE)
                return 1 if settings.DEVICE == "cpu" else max(1, settings.BEAM_SIZE)

            bucketed: Dict[int, List[Tuple[int, str]]] = {}
            for idx, text in still_uncached:
                b = _beam_for_text(text)
                bucketed.setdefault(b, []).append((idx, text))

            micro_batch_size = min(batch_size or settings.DEFAULT_BATCH_SIZE, 32)
            total_est_tokens = sum(max(1, len(t.split())) for _, t in still_uncached)
            done_est_tokens = 0
            ct2_translator = self.ct2_translators.get(direction)
            t_infer_start = time.time()

            for beam_count, bucket_items in bucketed.items():
                bucket_items.sort(key=lambda item: len(item[1]))
                for i in range(0, len(bucket_items), micro_batch_size):
                    sub_items = bucket_items[i : i + micro_batch_size]
                    chunk = [text for _, text in sub_items]

                    if self.processor:
                        preprocessed = self.processor.preprocess_batch(chunk, src_lang=src_lang, tgt_lang=tgt_lang)
                    else:
                        preprocessed = chunk

                    if ct2_translator is not None:
                        tokenized_batches = [
                            tokenizer.convert_ids_to_tokens(
                                tokenizer.encode(p, truncation=True, max_length=settings.MAX_LENGTH)
                            )
                            for p in preprocessed
                        ]
                        max_in_tokens = max((len(t) for t in tokenized_batches), default=8)
                        dynamic_max_tokens = min(256, max(14, max_in_tokens * 2 + 10))
                        ct2_results = ct2_translator.translate_batch(
                            tokenized_batches,
                            batch_type="tokens",
                            max_batch_size=settings.MAX_BATCH_TOKENS,
                            beam_size=beam_count,
                            max_decoding_length=dynamic_max_tokens,
                            no_repeat_ngram_size=3,
                            return_scores=False,
                        )
                        decoded = [
                            tokenizer.decode(
                                tokenizer.convert_tokens_to_ids(res.hypotheses[0]),
                                skip_special_tokens=True,
                            )
                            for res in ct2_results
                        ]
                    else:
                        inputs = tokenizer(
                            preprocessed,
                            padding="longest",
                            truncation=True,
                            max_length=settings.MAX_LENGTH,
                            return_tensors="pt",
                            return_attention_mask=True,
                        ).to(settings.DEVICE)

                        in_len = inputs["input_ids"].shape[1]
                        # Scale max_new_tokens tightly to batch length so short labels exit quickly
                        dynamic_max_tokens = min(256, max(14, in_len * 2 + 10))

                        with torch.no_grad():
                            generated_tokens = model.generate(
                                **inputs,
                                use_cache=True,
                                min_length=0,
                                max_new_tokens=dynamic_max_tokens,
                                num_beams=beam_count,
                                no_repeat_ngram_size=3,
                                do_sample=False,
                                pad_token_id=tokenizer.pad_token_id,
                                eos_token_id=tokenizer.eos_token_id,
                            )

                        with tokenizer.as_target_tokenizer():
                            decoded = tokenizer.batch_decode(
                                generated_tokens.detach().cpu().numpy(),
                                skip_special_tokens=True
                            )

                    if self.processor:
                        postprocessed = self.processor.postprocess_batch(decoded, lang=tgt_lang)
                    else:
                        postprocessed = decoded

                    new_pairs: List[Tuple[str, str]] = []
                    with self._cache_lock:
                        for (orig_idx, orig_text), trans_text in zip(sub_items, postprocessed):
                            results[orig_idx] = trans_text
                            key = (src_lang, tgt_lang, orig_text)
                            self._cache[key] = trans_text
                            self._cache.move_to_end(key)
                            new_pairs.append((orig_text, trans_text))
                        while len(self._cache) > self._max_cache_size:
                            self._cache.popitem(last=False)
                    self._save_disk_cache(src_lang, tgt_lang, new_pairs)

                    done_est_tokens += sum(max(1, len(t.split())) for t in chunk)
                    if progress_cb:
                        try:
                            progress_cb(done_est_tokens, total_est_tokens)
                        except Exception:
                            pass

            infer_ms = round((time.time() - t_infer_start) * 1000, 1)
            backend_name = "ctranslate2" if ct2_translator is not None else "pytorch"
            logger.info(
                f"[Engine] backend={backend_name} device={settings.DEVICE} "
                f"uncached={len(still_uncached)}/{len(sentences)} tokens~={total_est_tokens} infer_ms={infer_ms}"
            )

        self._warmed_up = True
        return [r or "" for r in results]
