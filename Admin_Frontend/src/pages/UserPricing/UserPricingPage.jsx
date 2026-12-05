import React, { useState, useEffect, useCallback } from 'react';
import {
  Images,
  BookOpen,
  RefreshCw,
  Loader2,
  Save,
  ChevronRight,
  ChevronDown,
  IndianRupee,
  Plus,
  Trash2,
  Check,
  Minus,
  Sparkles,
  Sliders,
  Table2,
  Search,
  Layers
} from 'lucide-react';
import AdminHeaderActions from '../../components/AdminHeaderActions';
import { useToast } from '../../components/CustomToast';
import { getAdminPlans, updateAdminPlan } from '../../services/adminApi';

const FEATURE_GROUPS = [
  {
    title: 'Publishing & Creation',
    items: [
      { key: 'publishingSupport', label: 'Publishing Support' },
      { key: 'batchConvert', label: 'Batch File Convert' },
      { key: 'autoLinkDetection', label: 'Auto Link Detection (PDF)' },
      { key: 'downloadPdf', label: 'Download High-Quality PDF' },
      { key: 'languageOptions', label: 'AI Language Translation' },
      { key: 'urlMediaEmbed', label: 'Embed Image/Video/Audio URL' }
    ]
  },
  {
    title: 'Branding & Privacy',
    items: [
      { key: 'customBranding', label: 'Custom Branding & Logo' },
      { key: 'removeWatermark', label: 'Remove Flipibook Watermark' },
      { key: 'passwordProtection', label: 'Password Protection' },
      { key: 'websiteEmbed', label: 'Website Embed' },
      { key: 'customDomain', label: 'Custom Domain' },
      { key: 'privateEmailSharing', label: 'Private Email Sharing' }
    ]
  },
  {
    title: 'Marketing & Support',
    items: [
      { key: 'leadForm', label: 'Lead Capture Form' },
      { key: 'analytics', label: 'Flipbook Analytics' },
      { key: 'prioritySupport', label: 'Priority Ticket Support' }
    ]
  },
  {
    title: '3D & AR Studio',
    items: [
      { key: 'arPlacement', label: 'AR Placement' },
      { key: 'arRotationZoom', label: 'AR Rotation & Zoom' },
      { key: 'qrArAccess', label: 'QR AR Access' },
      { key: 'arHotspots', label: 'Interactive AR Hotspots' },
      { key: 'arOcclusion', label: 'AR Occlusion' }
    ]
  }
];

const AUTO_SYNCED_COMPARISON_KEYS = new Set([
  // Auto-synced from Pricing & Quotas
  'MediaGallery',
  'bookAssets',
  'numFlipbooks',
  'maxPagesPerBook',
  'numDevices',
  'num3dModelUploads',
  'availableTemplates',
  'highQualityPdfExport',
  // Auto-synced from Feature Access toggles
  'batchFlipbookCreation',
  'autoLinkDetection',
  'urlMediaEmbed',
  'customLogo',
  'removeLayoutWatermark',
  'leadsfromcustomer',
  'leadCaptureForms',
  'totalViews',
  'avgTimePerPage',
  'priorityTicketSupport',
  'privateEmailSharing',
  'qrArAccess',
  'rotationZoomAr',
  'interactiveArHotspots',
  'arOcclusion',
  'selectedTextTranslation'
]);

const MB = 1024 * 1024;
const GB = 1024 * 1024 * 1024;

const bytesToInputParts = (bytes) => {
  const b = Math.max(0, Number(bytes) || 0);
  if (b >= GB && b % GB === 0) {
    return { value: String(b / GB), unit: 'GB' };
  }
  if (b >= GB && b / GB >= 1) {
    const gbVal = b / GB;
    if (Math.abs(gbVal - Math.round(gbVal * 100) / 100) < 0.01 && b >= 1024 * MB) {
      return { value: String(Number(gbVal.toFixed(2))), unit: 'GB' };
    }
  }
  const mbVal = b / MB;
  return { value: String(Number(mbVal.toFixed(2))), unit: 'MB' };
};

const partsToBytes = (value, unit) => {
  const num = Math.max(0, parseFloat(value) || 0);
  return unit === 'GB' ? Math.round(num * GB) : Math.round(num * MB);
};

const formatBytesHuman = (bytes, isUnlimited = false) => {
  if (isUnlimited) return 'Unlimited';
  const b = Math.max(0, Number(bytes) || 0);
  if (b >= GB) {
    const val = b / GB;
    return `${Number.isInteger(val) ? val : val.toFixed(2)} GB`;
  }
  const mb = b / MB;
  return `${Number.isInteger(mb) ? mb : mb.toFixed(1)} MB`;
};

const parseMaxPagesInput = (raw) => {
  if (raw === undefined || raw === null) return '12';
  const str = String(raw).trim();
  if (!str || str.toLowerCase().includes('unlimited') || str === '-1') return '-1';
  const matches = str.match(/\d+/g);
  if (!matches || matches.length === 0) return '12';
  return String(matches[matches.length - 1]);
};

export default function UserPricingPage() {
  const { showToast } = useToast();
  const [plans, setPlans] = useState([]);
  const [comparisonSchema, setComparisonSchema] = useState([]);
  const [loading, setLoading] = useState(true);

  // Selected plan for detail view (null = cards list view)
  const [selectedPlan, setSelectedPlan] = useState(null);

  // Form states for selected plan
  const [monthlyPrice, setMonthlyPrice] = useState('0');
  const [annualMonthlyPrice, setAnnualMonthlyPrice] = useState('0');
  const [maxFlipbooks, setMaxFlipbooks] = useState('1');
  const [maxPagesPerBook, setMaxPagesPerBook] = useState('12');
  const [maxDevices, setMaxDevices] = useState('1');
  const [isActive, setIsActive] = useState(true);

  const [bookVal, setBookVal] = useState('100');
  const [bookUnit, setBookUnit] = useState('MB');
  const [bookUnlimited, setBookUnlimited] = useState(false);
  const [mediaVal, setMediaVal] = useState('100');
  const [mediaUnit, setMediaUnit] = useState('MB');

  // Section 03: Card Display & Highlights
  const [planName, setPlanName] = useState('');
  const [subtitleName, setSubtitleName] = useState('');
  const [description, setDescription] = useState('');
  const [buttonText, setButtonText] = useState('');
  const [highlightsTitle, setHighlightsTitle] = useState('Included highlights');
  const [highlights, setHighlights] = useState([]);
  const [isPopular, setIsPopular] = useState(false);

  // Section 04: Extended Limits
  const [max3dModels, setMax3dModels] = useState('Default presets');
  const [maxTemplates, setMaxTemplates] = useState('5');
  const [maxQrCodes, setMaxQrCodes] = useState('0');
  const [pdfExportQuality, setPdfExportQuality] = useState('None');

  // Section 05: Feature Access Toggles
  const [features, setFeatures] = useState({});

  // Section 06: Comparison Table Matrix Values
  const [comparisonValues, setComparisonValues] = useState({});
  const [selectedMatrixSection, setSelectedMatrixSection] = useState('');
  const [activeTab, setActiveTab] = useState('pricing');
  const [matrixSearch, setMatrixSearch] = useState('');

  const [saving, setSaving] = useState(false);

  const populateForm = (plan) => {
    const bookParts = bytesToInputParts(plan?.storage?.maxStorage ?? 100 * MB);
    const mediaParts = bytesToInputParts(plan?.limits?.maxMediaStorage ?? 100 * MB);

    setMonthlyPrice(String(plan?.pricing?.monthlyPrice ?? plan?.price ?? 0));
    setAnnualMonthlyPrice(String(plan?.pricing?.annualMonthlyPrice ?? 0));
    setMaxFlipbooks(String(plan?.limits?.maxFlipbooks ?? 1));
    setMaxPagesPerBook(parseMaxPagesInput(plan?.limits?.maxPagesPerBook));
    setMaxDevices(String(plan?.limits?.maxDevices ?? 1));
    setIsActive(plan?.isActive !== false);

    setBookVal(bookParts.value);
    setBookUnit(bookParts.unit);
    setBookUnlimited(Boolean(plan?.storage?.isUnlimited));
    setMediaVal(mediaParts.value);
    setMediaUnit(mediaParts.unit);

    setPlanName(plan?.name || '');
    setSubtitleName(plan?.subtitleName || '');
    setDescription(plan?.description || '');
    setButtonText(plan?.buttonText || '');
    setHighlightsTitle(plan?.highlightsTitle || 'Included highlights');
    setHighlights(Array.isArray(plan?.highlights) ? [...plan.highlights] : []);
    setIsPopular(Boolean(plan?.isPopular));

    setMax3dModels(String(plan?.limits?.max3dModels ?? 'Default presets'));
    setMaxTemplates(String(plan?.limits?.maxTemplates ?? '5'));
    setMaxQrCodes(String(plan?.limits?.maxQrCodes ?? '0'));
    setPdfExportQuality(String(plan?.limits?.pdfExportQuality ?? 'None'));

    setFeatures({ ...(plan?.features || {}) });
    setComparisonValues({ ...(plan?.comparisonValues || {}) });
  };

  const fetchPlans = useCallback(async (keepSelectedId = null) => {
    setLoading(true);
    try {
      const res = await getAdminPlans();
      if (res?.success) {
        const list = Array.isArray(res.plans) ? res.plans : [];
        setPlans(list);
        if (Array.isArray(res.comparisonSections)) {
          setComparisonSchema(res.comparisonSections);
        }
        if (keepSelectedId) {
          const updated = list.find((p) => p.planId === keepSelectedId);
          if (updated) {
            setSelectedPlan(updated);
            populateForm(updated);
          }
        }
      } else {
        showToast(res?.message || 'Failed to load plans', 'error');
      }
    } catch (err) {
      console.error('[UserPricingPage] Error fetching plans:', err);
      showToast(err?.response?.data?.message || 'Failed to load pricing plans', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPlans();
  }, [fetchPlans]);

  // Live-sync admin view when plans are updated (e.g. from another admin tab)
  useEffect(() => {
    let es = null;
    try {
      es = new EventSource('/api/realtime/events', { withCredentials: true });
      es.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data || '{}');
          if (data?.resource === 'plan') {
            fetchPlans(selectedPlan?.planId || null);
          }
        } catch (_) {}
      };
    } catch (_) {}
    return () => {
      if (es) es.close();
    };
  }, [fetchPlans, selectedPlan?.planId]);

  const handleOpenPlan = (plan) => {
    setSelectedPlan(plan);
    setActiveTab('pricing');
    setMatrixSearch('');
    const firstSection = comparisonSchema.find((s) => s.title !== 'General & Storage')?.title || '';
    setSelectedMatrixSection(firstSection);
    populateForm(plan);
  };

  const isFreePlan =
    selectedPlan?.billingCycle === 'free' ||
    Number(selectedPlan?.tier) === 1 ||
    String(selectedPlan?.name || '').toLowerCase() === 'bronze';

  const handleMonthlyPriceChange = (rawVal) => {
    setMonthlyPrice(rawVal);
    if (isFreePlan) {
      setAnnualMonthlyPrice('0');
      return;
    }
    const num = Math.max(0, parseFloat(rawVal) || 0);
    setAnnualMonthlyPrice(String(Math.round(num * 0.98)));
  };

  const handleSavePlan = async (e) => {
    e.preventDefault();
    if (!selectedPlan) return;

    setSaving(true);
    try {
      const nextBookBytes = bookUnlimited
        ? Number(selectedPlan?.storage?.maxStorage || 100 * MB)
        : partsToBytes(bookVal, bookUnit);
      const nextMediaBytes = partsToBytes(mediaVal, mediaUnit);

      const payload = {
        name: planName.trim() || selectedPlan.name,
        subtitleName: subtitleName.trim(),
        description: description.trim(),
        buttonText: buttonText.trim(),
        highlightsTitle: highlightsTitle.trim() || 'Included highlights',
        highlights: highlights.map((h) => String(h || '').trim()).filter(Boolean),
        isPopular,
        pricing: {
          monthlyPrice: isFreePlan ? 0 : (Number(monthlyPrice) || 0),
          annualMonthlyPrice: isFreePlan ? 0 : (Number(annualMonthlyPrice) || 0)
        },
        limits: {
          maxMediaStorage: nextMediaBytes,
          formattedMediaStorage: formatBytesHuman(nextMediaBytes, false),
          maxFlipbooks: Number(maxFlipbooks),
          maxPagesPerBook: Number(maxPagesPerBook),
          maxDevices: Number(maxDevices),
          max3dModels: max3dModels.trim(),
          maxTemplates: maxTemplates.trim(),
          maxQrCodes: maxQrCodes.trim(),
          pdfExportQuality: pdfExportQuality.trim()
        },
        storage: {
          maxStorage: nextBookBytes,
          formattedStorage: formatBytesHuman(nextBookBytes, bookUnlimited),
          isUnlimited: bookUnlimited
        },
        features,
        comparisonValues,
        isActive
      };

      const res = await updateAdminPlan(selectedPlan.planId, payload);
      if (res?.success) {
        showToast(`${selectedPlan.name} plan updated successfully`, 'success');
        await fetchPlans(selectedPlan.planId);
      } else {
        showToast(res?.message || 'Failed to update plan', 'error');
      }
    } catch (err) {
      console.error('[UserPricingPage] Error updating plan:', err);
      showToast(err?.response?.data?.message || 'Failed to update plan', 'error');
    } finally {
      setSaving(false);
    }
  };

  // =========================================================================
  // VIEW 1: PLAN CARDS LIST (Matched to TemplateManagementPage.jsx)
  // =========================================================================
  const renderPlansList = () => (
    <div className="w-full flex flex-col gap-[1vw] font-sans text-slate-800 antialiased">
      {/* Top Header */}
      <div className="flex items-start justify-between shrink-0">
        <div>
          <h1 className="text-[1.45vw] font-semibold text-slate-900 tracking-tight leading-tight">
            User Pricing
          </h1>
          <p className="text-[0.76vw] text-slate-600 font-normal mt-[0.1vw]">
            Select a subscription plan to manage its pricing, storage quotas, and features.
          </p>
        </div>

        <div className="flex items-center gap-[0.7vw]">
          <button
            type="button"
            onClick={() => fetchPlans()}
            disabled={loading}
            className="inline-flex items-center gap-[0.4vw] px-[0.9vw] py-[0.42vw] text-[0.76vw] font-medium bg-white border-[1.5px] border-slate-300 hover:border-slate-400 text-slate-700 hover:bg-slate-50 rounded-[0.55vw] shadow-xs transition-all cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-[0.85vw] h-[0.85vw] ${loading ? 'animate-spin text-[#F05338]' : 'text-slate-500'}`} />
            <span>Refresh</span>
          </button>
          <AdminHeaderActions />
        </div>
      </div>

      {loading && plans.length === 0 ? (
        <div className="py-[6vw] flex flex-col items-center justify-center text-slate-400">
          <Loader2 className="w-[1.8vw] h-[1.8vw] animate-spin text-[#F05338] mb-[0.5vw]" />
          <span className="text-[0.78vw] font-medium">Loading plans...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-[0.95vw] mt-[0.4vw]">
          {plans.map((plan) => {
            const sym = plan?.pricing?.currencySymbol || '₹';
            const mPrice = plan?.pricing?.monthlyPrice ?? plan?.price ?? 0;
            const aPrice = plan?.pricing?.annualMonthlyPrice ?? 0;
            const isUnlim = Boolean(plan?.storage?.isUnlimited);
            const bookBytes = plan?.storage?.maxStorage ?? 0;
            const mediaBytes = plan?.limits?.maxMediaStorage ?? 0;

            return (
              <button
                key={plan.planId}
                type="button"
                onClick={() => handleOpenPlan(plan)}
                className="group text-left bg-white rounded-[0.75vw] p-[1.15vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-md hover:border-slate-300 transition-all cursor-pointer flex flex-col justify-between"
              >
                <div>
                  {/* Top Row: Plan Color + Name + Status */}
                  <div className="flex items-center justify-between gap-[0.5vw] mb-[0.85vw]">
                    <div className="flex items-center gap-[0.5vw]">
                      <span
                        className="w-[0.65vw] h-[0.65vw] rounded-full shrink-0"
                        style={{ backgroundColor: plan.iconColor || '#F05338' }}
                      />
                      <h2 className="text-[1vw] font-semibold text-slate-900 leading-tight">
                        {plan.name}
                      </h2>
                    </div>
                    <span
                      className={`inline-block px-[0.7vw] py-[0.18vw] rounded-full text-[0.7vw] font-medium ${
                        plan.isActive !== false
                          ? 'bg-[#e6f9ed] text-[#1fb155]'
                          : 'bg-[#f3f4f6] text-[#6b7280]'
                      }`}
                    >
                      {plan.isActive !== false ? 'Active' : 'Inactive'}
                    </span>
                  </div>

                  {/* Price */}
                  <div className="mb-[0.95vw]">
                    {mPrice === 0 && aPrice === 0 ? (
                      <div>
                        <div className="text-[1.45vw] font-semibold text-[#1fb155] leading-tight tracking-tight">
                          Free
                        </div>
                        <p className="text-[0.72vw] text-slate-500 font-normal mt-[0.15vw] tabular-nums">
                          {sym}0 / month
                        </p>
                      </div>
                    ) : (
                      <div>
                        <div className="flex items-baseline gap-[0.25vw]">
                          <span className="text-[1.45vw] font-semibold text-slate-950 tabular-nums leading-tight tracking-tight">
                            {sym}{mPrice}
                          </span>
                          <span className="text-[0.74vw] text-slate-500 font-normal">/ month</span>
                        </div>
                        <p className="text-[0.72vw] text-slate-500 font-normal mt-[0.15vw] tabular-nums">
                          {sym}{aPrice}/mo billed annually
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Storage Summary */}
                  <div className="space-y-[0.35vw] pt-[0.75vw] border-t border-slate-100 text-[0.74vw]">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 font-normal">Book Assets</span>
                      <span className="font-medium text-slate-800 tabular-nums">
                        {formatBytesHuman(bookBytes, isUnlim)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 font-normal">Media Gallery</span>
                      <span className="font-medium text-slate-800 tabular-nums">
                        {formatBytesHuman(mediaBytes, false)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Footer Action */}
                <div className="mt-[0.95vw] pt-[0.7vw] border-t border-slate-100 flex items-center justify-between text-[0.74vw] font-medium text-[#F05338] group-hover:text-[#d94127]">
                  <span>Configure Plan</span>
                  <ChevronRight className="w-[0.9vw] h-[0.9vw] transition-transform group-hover:translate-x-0.5" />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  // =========================================================================
  // VIEW 2: INSIDE PLAN DETAIL (Matched to TemplateDetails.jsx)
  // =========================================================================
  const renderPlanDetail = () => {
    const sym = selectedPlan?.pricing?.currencySymbol || '₹';
    return (
      <form onSubmit={handleSavePlan} className="w-full h-[calc(100vh-4.2vw)] flex flex-col gap-[0.9vw] font-sans text-slate-800 antialiased overflow-hidden">
        {/* Top Navigation & Header Row */}
        <div className="flex items-center justify-between shrink-0">
          <div className="flex items-center gap-[0.65vw] text-[0.76vw]">
            <button
              type="button"
              onClick={() => setSelectedPlan(null)}
              className="flex items-center gap-[0.35vw] text-slate-700 hover:text-slate-950 font-medium transition cursor-pointer"
            >
              <svg
                className="w-[0.95vw] h-[0.95vw]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="19" y1="12" x2="5" y2="12" />
                <polyline points="12 19 5 12 12 5" />
              </svg>
              <span>Back to User Pricing</span>
            </button>
            <span className="text-slate-300">|</span>
            <span className="text-slate-500 font-normal">{selectedPlan.name} Plan</span>
          </div>

          <AdminHeaderActions />
        </div>

        {/* Main White Card Wrapper (fits screen height, scrolls internally) */}
        <div className="flex-1 min-h-0 flex flex-col bg-white rounded-[0.75vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-[1.3vw] gap-[1vw] overflow-hidden">
          {/* Title Header with Status Badge & Save Button */}
          <div className="flex flex-wrap items-center justify-between gap-[1vw] pb-[0.9vw] border-b border-slate-100 shrink-0">
            <div>
              <div className="flex items-center gap-[0.55vw]">
                <span
                  className="w-[0.7vw] h-[0.7vw] rounded-full shrink-0"
                  style={{ backgroundColor: selectedPlan.iconColor || '#F05338' }}
                />
                <h1 className="text-[1.4vw] font-semibold text-slate-900 tracking-tight leading-tight">
                  {planName || selectedPlan.name} Plan
                </h1>
                <span className="inline-block px-[0.65vw] py-[0.16vw] rounded-full text-[0.68vw] font-medium bg-slate-100 text-slate-600">
                  Tier {selectedPlan.tier}
                </span>
                {isPopular && (
                  <span className="inline-block px-[0.65vw] py-[0.16vw] rounded-full text-[0.68vw] font-semibold bg-orange-50 text-[#F05338] border border-orange-200/70">
                    Popular
                  </span>
                )}
              </div>
              <p className="text-[0.74vw] text-slate-500 font-normal mt-[0.15vw]">
                Configure pricing, quotas, card presentation, feature gates, and comparison matrix with instant live sync.
              </p>
            </div>

            <div className="flex items-center gap-[0.65vw]">
              <button
                type="button"
                onClick={() => setIsActive((v) => !v)}
                className={`inline-flex items-center gap-[0.45vw] px-[0.75vw] py-[0.4vw] rounded-[0.55vw] border text-[0.74vw] font-medium transition cursor-pointer ${
                  isActive
                    ? 'bg-emerald-50/70 border-emerald-200 text-emerald-700'
                    : 'bg-slate-50 border-slate-200 text-slate-500'
                }`}
              >
                <span className={`w-[0.48vw] h-[0.48vw] rounded-full ${isActive ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                <span>{isActive ? 'Active' : 'Inactive'}</span>
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-[0.4vw] px-[1vw] py-[0.44vw] bg-[#F05338] hover:bg-[#d94127] text-white rounded-[0.55vw] text-[0.76vw] font-medium shadow-xs transition-all cursor-pointer active:scale-95 disabled:opacity-60"
              >
                {saving ? <Loader2 className="w-[0.85vw] h-[0.85vw] animate-spin" /> : <Save className="w-[0.85vw] h-[0.85vw]" />}
                <span>{saving ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>
          </div>

          {/* Segmented Tabs Bar */}
          {(() => {
            const totalFeatCount = FEATURE_GROUPS.reduce((acc, g) => acc + g.items.length, 0);
            const enabledFeatCount = FEATURE_GROUPS.reduce(
              (acc, g) => acc + g.items.filter((i) => Boolean(features?.[i.key])).length,
              0
            );
            const matrixCount = comparisonSchema
              .filter((s) => s.title !== 'General & Storage')
              .reduce((acc, s) => acc + (s.rows || []).filter((r) => !AUTO_SYNCED_COMPARISON_KEYS.has(r.key)).length, 0);

            const tabs = [
              { id: 'pricing', label: 'Pricing & Quotas', icon: IndianRupee },
              { id: 'card', label: 'Card & Highlights', icon: Sparkles, badge: `${highlights.length}` },
              { id: 'features', label: 'Feature Access', icon: Sliders, badge: `${enabledFeatCount}/${totalFeatCount}` },
              { id: 'matrix', label: 'Comparison Matrix', icon: Table2, badge: `${matrixCount}` }
            ];

            return (
              <div className="flex flex-wrap items-center gap-[0.45vw] bg-slate-100/80 p-[0.35vw] rounded-[0.65vw] border border-slate-200/70 shrink-0">
                {tabs.map((tab) => {
                  const IconComp = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`inline-flex items-center gap-[0.4vw] px-[0.85vw] py-[0.42vw] rounded-[0.48vw] text-[0.75vw] font-medium transition-all cursor-pointer ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs border border-slate-200/80'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-white/50 border border-transparent'
                      }`}
                    >
                      <IconComp className={`w-[0.82vw] h-[0.82vw] ${active ? 'text-[#F05338]' : 'text-slate-400'}`} />
                      <span>{tab.label}</span>
                      {tab.badge && (
                        <span
                          className={`px-[0.4vw] py-[0.06vw] rounded-full text-[0.65vw] font-semibold tabular-nums ${
                            active ? 'bg-orange-50 text-[#F05338]' : 'bg-slate-200/70 text-slate-600'
                          }`}
                        >
                          {tab.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })()}

          {/* Scrollable Tab Content Area */}
          <div className="flex-1 min-h-0 overflow-y-auto pr-[0.35vw]">
          {/* TAB 1: Pricing & Quotas */}
          {activeTab === 'pricing' && (
          <div className="space-y-[1.4vw]">
          {/* Section 01: Pricing & Plan Limits */}
          <div>
            <div className="flex items-center gap-[0.45vw] mb-[0.85vw]">
              <span className="text-[0.72vw] font-semibold text-[#F05338] bg-orange-50 px-[0.45vw] py-[0.1vw] rounded-[0.3vw]">
                01
              </span>
              <h2 className="text-[0.95vw] font-semibold text-slate-900">
                Pricing &amp; Plan Limits
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-[1vw]">
              <div>
                <label className="block text-[0.74vw] font-medium text-slate-700 mb-[0.35vw]">
                  Monthly Price ({sym})
                </label>
                <div className="relative">
                  <IndianRupee className="w-[0.85vw] h-[0.85vw] text-slate-400 absolute left-[0.7vw] top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="number"
                    min="0"
                    disabled={isFreePlan}
                    value={isFreePlan ? '0' : monthlyPrice}
                    onChange={(e) => handleMonthlyPriceChange(e.target.value)}
                    className="w-full pl-[2vw] pr-[0.75vw] py-[0.45vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.78vw] text-slate-800 focus:outline-none focus:border-[#F05338] focus:ring-2 focus:ring-[#F05338]/10 transition-all font-normal shadow-xs disabled:bg-slate-100 disabled:text-slate-400 disabled:border-slate-200 disabled:cursor-not-allowed"
                  />
                </div>
                {isFreePlan && (
                  <p className="text-[0.68vw] text-slate-400 font-normal mt-[0.25vw]">
                    Free plan amount is always {sym}0
                  </p>
                )}
              </div>

              <div>
                <label className="block text-[0.74vw] font-medium text-slate-700 mb-[0.35vw]">
                  Annual Price / Month ({sym}) {!isFreePlan && <span className="text-[0.68vw] text-slate-400 font-normal">(2% off)</span>}
                </label>
                <div className="relative">
                  <IndianRupee className="w-[0.85vw] h-[0.85vw] text-slate-400 absolute left-[0.7vw] top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="number"
                    min="0"
                    disabled
                    value={isFreePlan ? '0' : annualMonthlyPrice}
                    readOnly
                    className="w-full pl-[2vw] pr-[0.75vw] py-[0.45vw] bg-slate-100 border-[1.5px] border-slate-200 rounded-[0.55vw] text-[0.78vw] text-slate-500 cursor-not-allowed font-normal shadow-xs"
                  />
                </div>
                <p className="text-[0.68vw] text-slate-500 font-normal mt-[0.25vw] tabular-nums">
                  Billed {sym}{isFreePlan ? 0 : (Number(annualMonthlyPrice) || 0) * 12} / year
                </p>
              </div>
            </div>

            {/* Flipbook Count, Page Count & Device Count in same row */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-[1vw] mt-[1vw]">
              <div>
                <label className="block text-[0.74vw] font-medium text-slate-700 mb-[0.35vw]">
                  Max Flipbooks (-1 = Unlimited)
                </label>
                <input
                  type="number"
                  value={maxFlipbooks}
                  onChange={(e) => setMaxFlipbooks(e.target.value)}
                  className="w-full px-[0.75vw] py-[0.45vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.78vw] text-slate-800 focus:outline-none focus:border-[#F05338] focus:ring-2 focus:ring-[#F05338]/10 transition-all font-normal shadow-xs"
                />
              </div>

              <div>
                <label className="block text-[0.74vw] font-medium text-slate-700 mb-[0.35vw]">
                  Max Pages per Flipbook (-1 = Unlimited)
                </label>
                <input
                  type="number"
                  value={maxPagesPerBook}
                  onChange={(e) => setMaxPagesPerBook(e.target.value)}
                  className="w-full px-[0.75vw] py-[0.45vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.78vw] text-slate-800 focus:outline-none focus:border-[#F05338] focus:ring-2 focus:ring-[#F05338]/10 transition-all font-normal shadow-xs"
                />
              </div>

              <div>
                <label className="block text-[0.74vw] font-medium text-slate-700 mb-[0.35vw]">
                  Number of Devices
                </label>
                <input
                  type="number"
                  min="1"
                  value={maxDevices}
                  onChange={(e) => setMaxDevices(e.target.value)}
                  className="w-full px-[0.75vw] py-[0.45vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.78vw] text-slate-800 focus:outline-none focus:border-[#F05338] focus:ring-2 focus:ring-[#F05338]/10 transition-all font-normal shadow-xs"
                />
              </div>
            </div>
          </div>

          {/* Section 02: Storage Quotas */}
          <div className="pt-[0.4vw] border-t border-slate-100">
            <div className="flex items-center justify-between mb-[0.85vw]">
              <div className="flex items-center gap-[0.45vw]">
                <span className="text-[0.72vw] font-semibold text-[#F05338] bg-orange-50 px-[0.45vw] py-[0.1vw] rounded-[0.3vw]">
                  02
                </span>
                <h2 className="text-[0.95vw] font-semibold text-slate-900">
                  Storage Quotas
                </h2>
              </div>

              <span className="text-[0.74vw] text-slate-500 font-normal tabular-nums">
                Combined:{' '}
                <strong className="font-semibold text-slate-900">
                  {bookUnlimited
                    ? 'Unlimited'
                    : formatBytesHuman(
                        partsToBytes(bookVal, bookUnit) + partsToBytes(mediaVal, mediaUnit),
                        false
                      )}
                </strong>
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-[1vw]">
              {/* Book Assets Storage */}
              <div className="space-y-[0.35vw]">
                <div className="flex items-center justify-between">
                  <label className="text-[0.74vw] font-medium text-slate-700 flex items-center gap-[0.4vw]">
                    <BookOpen className="w-[0.9vw] h-[0.9vw] text-indigo-600" />
                    <span>Book Assets Storage</span>
                  </label>
                  <label className="inline-flex items-center gap-[0.35vw] text-[0.72vw] font-medium text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bookUnlimited}
                      onChange={(e) => setBookUnlimited(e.target.checked)}
                      className="rounded border-slate-300 text-[#F05338] focus:ring-[#F05338]"
                    />
                    <span>Unlimited</span>
                  </label>
                </div>
                <div className="flex items-center gap-[0.55vw]">
                  <input
                    type="number"
                    min="0"
                    step="any"
                    disabled={bookUnlimited}
                    value={bookVal}
                    onChange={(e) => setBookVal(e.target.value)}
                    className="flex-1 px-[0.75vw] py-[0.45vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.78vw] text-slate-800 focus:outline-none focus:border-[#F05338] focus:ring-2 focus:ring-[#F05338]/10 transition-all font-normal shadow-xs disabled:bg-slate-100 disabled:text-slate-400 disabled:border-slate-200 disabled:cursor-not-allowed"
                    required={!bookUnlimited}
                  />
                  <select
                    disabled={bookUnlimited}
                    value={bookUnit}
                    onChange={(e) => setBookUnit(e.target.value)}
                    className="px-[0.8vw] py-[0.45vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.76vw] font-medium text-slate-700 focus:outline-none focus:border-[#F05338] cursor-pointer shadow-xs disabled:bg-slate-100"
                  >
                    <option value="MB">MB</option>
                    <option value="GB">GB</option>
                  </select>
                </div>
                <p className="text-[0.68vw] text-slate-500 font-normal">
                  Used for flipbook pages, PDFs, and in-book media
                </p>
              </div>

              {/* Media Gallery Storage */}
              <div className="space-y-[0.35vw]">
                <label className="text-[0.74vw] font-medium text-slate-700 flex items-center gap-[0.4vw]">
                  <Images className="w-[0.9vw] h-[0.9vw] text-[#F05338]" />
                  <span>Media Gallery Storage</span>
                </label>
                <div className="flex items-center gap-[0.55vw]">
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={mediaVal}
                    onChange={(e) => setMediaVal(e.target.value)}
                    className="flex-1 px-[0.75vw] py-[0.45vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.78vw] text-slate-800 focus:outline-none focus:border-[#F05338] focus:ring-2 focus:ring-[#F05338]/10 transition-all font-normal shadow-xs"
                    required
                  />
                  <select
                    value={mediaUnit}
                    onChange={(e) => setMediaUnit(e.target.value)}
                    className="px-[0.8vw] py-[0.45vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.76vw] font-medium text-slate-700 focus:outline-none focus:border-[#F05338] cursor-pointer shadow-xs"
                  >
                    <option value="MB">MB</option>
                    <option value="GB">GB</option>
                  </select>
                </div>
                <p className="text-[0.68vw] text-slate-500 font-normal">
                  Used for uploaded gallery Images, Videos, Audio, GIFs &amp; 3D Models
                </p>
              </div>
            </div>
          </div>

          {/* Section 03: Extended Limits (inside Pricing & Quotas tab) */}
          <div className="pt-[0.8vw] border-t border-slate-100">
            <div className="flex items-center gap-[0.45vw] mb-[0.85vw]">
              <span className="text-[0.72vw] font-semibold text-[#F05338] bg-orange-50 px-[0.45vw] py-[0.1vw] rounded-[0.3vw]">
                03
              </span>
              <h2 className="text-[0.95vw] font-semibold text-slate-900">
                Extended Plan Limits
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-[0.9vw]">
              <div>
                <label className="block text-[0.74vw] font-medium text-slate-700 mb-[0.3vw]">3D Model Uploads</label>
                <input
                  type="text"
                  value={max3dModels}
                  onChange={(e) => setMax3dModels(e.target.value)}
                  placeholder="e.g. 10 models"
                  className="w-full px-[0.75vw] py-[0.45vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.78vw] text-slate-800 focus:outline-none focus:border-[#F05338]"
                />
              </div>
              <div>
                <label className="block text-[0.74vw] font-medium text-slate-700 mb-[0.3vw]">Available Templates</label>
                <input
                  type="text"
                  value={maxTemplates}
                  onChange={(e) => setMaxTemplates(e.target.value)}
                  placeholder="e.g. 50+"
                  className="w-full px-[0.75vw] py-[0.45vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.78vw] text-slate-800 focus:outline-none focus:border-[#F05338]"
                />
              </div>
              <div>
                <label className="block text-[0.74vw] font-medium text-slate-700 mb-[0.3vw]">QR Codes Limit</label>
                <input
                  type="text"
                  value={maxQrCodes}
                  onChange={(e) => setMaxQrCodes(e.target.value)}
                  placeholder="e.g. Unlimited"
                  className="w-full px-[0.75vw] py-[0.45vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.78vw] text-slate-800 focus:outline-none focus:border-[#F05338]"
                />
              </div>
              <div>
                <label className="block text-[0.74vw] font-medium text-slate-700 mb-[0.3vw]">PDF Export Quality</label>
                <input
                  type="text"
                  value={pdfExportQuality}
                  onChange={(e) => setPdfExportQuality(e.target.value)}
                  placeholder="e.g. 1080p / 2K-4K"
                  className="w-full px-[0.75vw] py-[0.45vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.78vw] text-slate-800 focus:outline-none focus:border-[#F05338]"
                />
              </div>
            </div>
          </div>
          </div>
          )}

          {/* TAB 2: Card & Highlights + Live Card Preview */}
          {activeTab === 'card' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-[1.3vw] lg:h-full lg:min-h-0 items-start">
            <div className="lg:col-span-7 lg:h-full lg:overflow-y-auto pr-[0.4vw] space-y-[0.95vw]">
              <div className="flex items-center justify-between">
                <h2 className="text-[0.95vw] font-semibold text-slate-900 flex items-center gap-[0.4vw]">
                  <Sparkles className="w-[0.9vw] h-[0.9vw] text-[#F05338]" />
                  <span>Card Content &amp; Highlights</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setIsPopular((v) => !v)}
                  className={`inline-flex items-center gap-[0.45vw] px-[0.7vw] py-[0.3vw] rounded-full border text-[0.72vw] font-medium transition cursor-pointer ${
                    isPopular
                      ? 'bg-orange-50 border-[#F05338] text-[#F05338]'
                      : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  <span>{isPopular ? '★ Popular Plan' : '☆ Mark Popular'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-[0.8vw]">
                <div>
                  <label className="block text-[0.73vw] font-medium text-slate-700 mb-[0.28vw]">Plan Name</label>
                  <input
                    type="text"
                    value={planName}
                    onChange={(e) => setPlanName(e.target.value)}
                    className="w-full px-[0.75vw] py-[0.44vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.78vw] text-slate-800 focus:outline-none focus:border-[#F05338]"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[0.73vw] font-medium text-slate-700 mb-[0.28vw]">Subtitle Badge</label>
                  <input
                    type="text"
                    value={subtitleName}
                    onChange={(e) => setSubtitleName(e.target.value)}
                    placeholder="e.g. Most Popular"
                    className="w-full px-[0.75vw] py-[0.44vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.78vw] text-slate-800 focus:outline-none focus:border-[#F05338]"
                  />
                </div>
                <div>
                  <label className="block text-[0.73vw] font-medium text-slate-700 mb-[0.28vw]">CTA Button Label</label>
                  <input
                    type="text"
                    value={buttonText}
                    onChange={(e) => setButtonText(e.target.value)}
                    placeholder="e.g. Choose Gold"
                    className="w-full px-[0.75vw] py-[0.44vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.78vw] text-slate-800 focus:outline-none focus:border-[#F05338]"
                  />
                </div>
                <div>
                  <label className="block text-[0.73vw] font-medium text-slate-700 mb-[0.28vw]">Highlights Heading</label>
                  <input
                    type="text"
                    value={highlightsTitle}
                    onChange={(e) => setHighlightsTitle(e.target.value)}
                    className="w-full px-[0.75vw] py-[0.44vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.78vw] text-slate-800 focus:outline-none focus:border-[#F05338]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[0.73vw] font-medium text-slate-700 mb-[0.28vw]">Card Description</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-[0.75vw] py-[0.44vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.78vw] text-slate-800 focus:outline-none focus:border-[#F05338] resize-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-[0.4vw]">
                  <label className="text-[0.74vw] font-medium text-slate-700">Highlights Bullet List</label>
                  <button
                    type="button"
                    onClick={() => setHighlights((prev) => [...prev, ''])}
                    className="inline-flex items-center gap-[0.25vw] px-[0.65vw] py-[0.26vw] text-[0.72vw] font-medium text-[#F05338] bg-orange-50 hover:bg-orange-100 rounded-[0.45vw] cursor-pointer"
                  >
                    <Plus className="w-[0.78vw] h-[0.78vw]" />
                    <span>Add Highlight</span>
                  </button>
                </div>
                <div className="space-y-[0.45vw]">
                  {highlights.map((item, idx) => (
                    <div key={idx} className="flex items-center gap-[0.4vw]">
                      <span className="text-[0.68vw] text-slate-400 w-[1.2vw] text-center tabular-nums">{idx + 1}.</span>
                      <input
                        type="text"
                        value={item}
                        onChange={(e) =>
                          setHighlights((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                        }
                        placeholder={`Highlight #${idx + 1}`}
                        className="flex-1 px-[0.7vw] py-[0.4vw] bg-white border-[1.5px] border-slate-300 rounded-[0.5vw] text-[0.76vw] text-slate-800 focus:outline-none focus:border-[#F05338]"
                      />
                      <button
                        type="button"
                        onClick={() => setHighlights((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-[0.4vw] text-slate-400 hover:text-red-500 rounded-[0.4vw] hover:bg-red-50 cursor-pointer"
                        title="Remove highlight"
                      >
                        <Trash2 className="w-[0.85vw] h-[0.85vw]" />
                      </button>
                    </div>
                  ))}
                  {highlights.length === 0 && (
                    <p className="text-[0.74vw] text-slate-400 py-[1vw] text-center border border-dashed border-slate-200 rounded-[0.5vw]">
                      No highlights added yet. Click &ldquo;Add Highlight&rdquo; to add bullet points.
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Live Card Preview */}
            <div className="lg:col-span-5 lg:sticky lg:top-0">
              <div className="rounded-[0.85vw] border border-slate-200 bg-slate-50/70 p-[1vw]">
                <p className="text-[0.68vw] font-semibold uppercase tracking-wider text-slate-400 mb-[0.65vw]">
                  Live Pricing Card Preview
                </p>
                <div
                  className={`rounded-[0.9vw] p-[1.25vw] bg-white transition-all ${
                    isPopular
                      ? 'border-2 border-[#ec5137] shadow-md ring-2 ring-[#ec5137]/10'
                      : 'border border-slate-200 shadow-xs'
                  }`}
                >
                  <div className="flex items-center justify-between mb-[0.5vw]">
                    <div className="flex items-center gap-[0.45vw]">
                      <span
                        className="w-[0.6vw] h-[0.6vw] rounded-full"
                        style={{ backgroundColor: selectedPlan.iconColor || '#F05338' }}
                      />
                      <h3 className="text-[1.05vw] font-bold text-slate-900">{planName || 'Plan'}</h3>
                    </div>
                    {subtitleName && (
                      <span className="px-[0.55vw] py-[0.12vw] rounded-full bg-orange-50 text-[#F05338] text-[0.66vw] font-semibold">
                        {subtitleName}
                      </span>
                    )}
                  </div>
                  <p className="text-[0.72vw] text-slate-500 min-h-[2vw] mb-[0.8vw]">
                    {description || 'Plan description appears here.'}
                  </p>
                  <div className="flex items-baseline gap-[0.25vw] mb-[0.85vw]">
                    <span className="text-[1.55vw] font-bold text-slate-900 tabular-nums">
                      {sym}{isFreePlan ? 0 : (monthlyPrice || 0)}
                    </span>
                    <span className="text-[0.72vw] text-slate-500">/ month</span>
                  </div>
                  <div className="w-full py-[0.45vw] rounded-[0.45vw] bg-[#ec5137] text-white text-center text-[0.75vw] font-semibold mb-[0.9vw]">
                    {buttonText || `Choose ${planName || selectedPlan.name}`}
                  </div>
                  <div className="pt-[0.7vw] border-t border-slate-100 space-y-[0.4vw]">
                    <p className="text-[0.76vw] font-semibold text-slate-800">
                      {highlightsTitle || 'Included highlights'}
                    </p>
                    <ul className="space-y-[0.35vw]">
                      {highlights.filter(Boolean).map((h, i) => (
                        <li key={i} className="flex items-start gap-[0.4vw] text-[0.71vw] text-slate-600">
                          <Check className="w-[0.85vw] h-[0.85vw] text-[#ec5137] shrink-0 mt-[0.1vw]" />
                          <span>{h}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          </div>
          )}

          {/* TAB 3: Feature Access Toggles */}
          {activeTab === 'features' && (
          <div className="space-y-[0.9vw]">
            <div className="flex items-center justify-between">
              <p className="text-[0.75vw] text-slate-500">
                Toggle feature entitlements for <strong className="text-slate-800">{planName || selectedPlan.name}</strong>. Changes sync to active users immediately.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-[1vw]">
              {FEATURE_GROUPS.map((group) => {
                const groupKeys = group.items.map((i) => i.key);
                const groupEnabledCount = groupKeys.filter((k) => Boolean(features?.[k])).length;
                const allOn = groupEnabledCount === groupKeys.length;
                return (
                  <div key={group.title} className="rounded-[0.7vw] border border-slate-200 p-[0.95vw] bg-slate-50/40 space-y-[0.65vw]">
                    <div className="flex items-center justify-between pb-[0.45vw] border-b border-slate-200/80">
                      <div className="flex items-center gap-[0.4vw]">
                        <h3 className="text-[0.82vw] font-semibold text-slate-900">{group.title}</h3>
                        <span className="px-[0.42vw] py-[0.06vw] rounded-full bg-slate-200/70 text-slate-600 text-[0.65vw] font-semibold tabular-nums">
                          {groupEnabledCount}/{groupKeys.length}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setFeatures((prev) => {
                            const next = { ...prev };
                            groupKeys.forEach((k) => {
                              next[k] = !allOn;
                            });
                            return next;
                          })
                        }
                        className="text-[0.7vw] font-medium text-[#F05338] hover:underline cursor-pointer"
                      >
                        {allOn ? 'Disable All' : 'Enable All'}
                      </button>
                    </div>

                    <div className="space-y-[0.45vw]">
                      {group.items.map((feat) => {
                        const enabled = Boolean(features?.[feat.key]);
                        return (
                          <div
                            key={feat.key}
                            onClick={() => setFeatures((prev) => ({ ...prev, [feat.key]: !enabled }))}
                            className="flex items-center justify-between gap-[0.6vw] px-[0.7vw] py-[0.46vw] rounded-[0.5vw] bg-white border border-slate-200/80 hover:border-slate-300 cursor-pointer transition-colors"
                          >
                            <span className="text-[0.75vw] text-slate-700 font-medium">{feat.label}</span>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={enabled}
                              onClick={(e) => {
                                e.stopPropagation();
                                setFeatures((prev) => ({ ...prev, [feat.key]: !enabled }));
                              }}
                              className={`relative inline-flex h-[1.15vw] w-[2.1vw] shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                                enabled ? 'bg-[#F05338]' : 'bg-slate-200'
                              }`}
                            >
                              <span
                                className={`inline-block h-[0.85vw] w-[0.85vw] transform rounded-full bg-white shadow-xs transition-transform ${
                                  enabled ? 'translate-x-[1.08vw]' : 'translate-x-[0.16vw]'
                                }`}
                              />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          )}

          {/* TAB 4: Comparison Matrix (Split Category Sidebar + Row Editor) */}
          {activeTab === 'matrix' && (() => {
            const editableSections = comparisonSchema.filter(
              (sec) =>
                sec.title !== 'General & Storage' &&
                (sec.rows || []).some((r) => !AUTO_SYNCED_COMPARISON_KEYS.has(r.key))
            );
            const activeSectionTitle =
              editableSections.some((s) => s.title === selectedMatrixSection)
                ? selectedMatrixSection
                : editableSections[0]?.title || '';
            const q = matrixSearch.trim().toLowerCase();

            const getRowMode = (rowKey) => {
              const rawVal = comparisonValues?.[rowKey];
              if (rawVal && typeof rawVal === 'object' && rawVal.type === 'check') return 'check';
              if (rawVal && typeof rawVal === 'object' && rawVal.type === 'dash') return 'dash';
              if (rawVal === undefined) return 'dash';
              return 'text';
            };

            const activeRows = q
              ? editableSections.flatMap((sec) =>
                  (sec.rows || [])
                    .filter((r) => !AUTO_SYNCED_COMPARISON_KEYS.has(r.key))
                    .filter((r) => String(r.label || '').toLowerCase().includes(q) || sec.title.toLowerCase().includes(q))
                    .map((r) => ({ ...r, sectionTitle: sec.title }))
                )
              : (editableSections.find((s) => s.title === activeSectionTitle)?.rows || [])
                  .filter((r) => !AUTO_SYNCED_COMPARISON_KEYS.has(r.key))
                  .map((r) => ({ ...r, sectionTitle: activeSectionTitle }));

            const bulkSetActiveRows = (val) => {
              setComparisonValues((prev) => {
                const next = { ...prev };
                activeRows.forEach((r) => {
                  next[r.key] = val;
                });
                return next;
              });
            };

            return (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-[1.1vw] items-start">
                {/* Left: Categories Sidebar */}
                <div className="lg:col-span-4 rounded-[0.75vw] border border-slate-200 bg-slate-50/60 p-[0.65vw] space-y-[0.3vw]">
                  <div className="px-[0.45vw] py-[0.3vw] flex items-center justify-between">
                    <span className="text-[0.7vw] font-semibold uppercase tracking-wider text-slate-400">
                      Categories ({editableSections.length})
                    </span>
                    <span className="text-[0.66vw] text-slate-400">General auto-synced</span>
                  </div>
                  <div className="space-y-[0.25vw] max-h-[30vw] overflow-y-auto pr-[0.15vw]">
                    {editableSections.map((sec) => {
                      const rows = (sec.rows || []).filter((r) => !AUTO_SYNCED_COMPARISON_KEYS.has(r.key));
                      const enabledCount = rows.filter((r) => getRowMode(r.key) !== 'dash').length;
                      const isSelected = !q && sec.title === activeSectionTitle;

                      return (
                        <button
                          key={sec.title}
                          type="button"
                          onClick={() => {
                            setMatrixSearch('');
                            setSelectedMatrixSection(sec.title);
                          }}
                          className={`w-full flex items-center justify-between gap-[0.5vw] px-[0.7vw] py-[0.52vw] rounded-[0.55vw] text-left transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-white text-slate-900 shadow-xs border border-slate-200 font-semibold'
                              : 'text-slate-600 hover:bg-white/70 hover:text-slate-900 border border-transparent font-medium'
                          }`}
                        >
                          <span className="text-[0.75vw] truncate">{sec.title}</span>
                          <span
                            className={`px-[0.45vw] py-[0.06vw] rounded-full text-[0.66vw] font-semibold tabular-nums shrink-0 ${
                              isSelected
                                ? 'bg-orange-50 text-[#F05338]'
                                : enabledCount > 0
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-200/70 text-slate-500'
                            }`}
                          >
                            {enabledCount}/{rows.length}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Right: Active Category Rows Editor */}
                <div className="lg:col-span-8 rounded-[0.75vw] border border-slate-200 bg-white overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-[0.6vw] px-[1vw] py-[0.75vw] border-b border-slate-100 bg-slate-50/50">
                    <div>
                      <h3 className="text-[0.9vw] font-semibold text-slate-900">
                        {q ? `Search Results (${activeRows.length})` : activeSectionTitle}
                      </h3>
                      <p className="text-[0.7vw] text-slate-500">
                        {q ? `Matching "${matrixSearch}" across all categories` : `Configure how ${planName || selectedPlan.name} appears in this section`}
                      </p>
                    </div>

                    <div className="flex items-center gap-[0.45vw]">
                      <div className="relative w-[13vw]">
                        <Search className="w-[0.8vw] h-[0.8vw] text-slate-400 absolute left-[0.6vw] top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={matrixSearch}
                          onChange={(e) => setMatrixSearch(e.target.value)}
                          placeholder="Search rows..."
                          className="w-full pl-[1.8vw] pr-[0.6vw] py-[0.34vw] bg-white border border-slate-200 rounded-[0.45vw] text-[0.72vw] text-slate-800 focus:outline-none focus:border-[#F05338]"
                        />
                      </div>
                      {activeRows.length > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() => bulkSetActiveRows({ type: 'check' })}
                            className="px-[0.55vw] py-[0.34vw] rounded-[0.45vw] border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100 text-[0.69vw] font-medium text-emerald-700 cursor-pointer"
                          >
                            All Yes
                          </button>
                          <button
                            type="button"
                            onClick={() => bulkSetActiveRows({ type: 'dash' })}
                            className="px-[0.55vw] py-[0.34vw] rounded-[0.45vw] border border-slate-200 bg-white hover:bg-slate-50 text-[0.69vw] font-medium text-slate-600 cursor-pointer"
                          >
                            All No
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="divide-y divide-slate-100 px-[1vw] max-h-[28vw] overflow-y-auto">
                    {activeRows.map((row) => {
                      const rawVal = comparisonValues?.[row.key];
                      const mode = getRowMode(row.key);
                      const textVal = mode === 'text' ? String(rawVal ?? '') : '';

                      return (
                        <div key={row.key} className="flex flex-col sm:flex-row sm:items-center justify-between gap-[0.6vw] py-[0.65vw]">
                          <div className="min-w-0">
                            <p className="text-[0.78vw] font-medium text-slate-800">{row.label}</p>
                            {q && (
                              <p className="text-[0.67vw] text-slate-400">{row.sectionTitle}</p>
                            )}
                          </div>
                          <div className="flex items-center gap-[0.45vw] shrink-0">
                            <div className="inline-flex rounded-[0.45vw] bg-slate-100 p-[0.18vw] border border-slate-200/80">
                              <button
                                type="button"
                                onClick={() =>
                                  setComparisonValues((prev) => ({ ...prev, [row.key]: { type: 'check' } }))
                                }
                                className={`inline-flex items-center gap-[0.2vw] px-[0.55vw] py-[0.24vw] rounded-[0.35vw] text-[0.7vw] font-medium transition cursor-pointer ${
                                  mode === 'check'
                                    ? 'bg-white text-emerald-700 shadow-xs'
                                    : 'text-slate-500 hover:text-slate-800'
                                }`}
                              >
                                <Check className="w-[0.75vw] h-[0.75vw]" />
                                <span>Included</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setComparisonValues((prev) => ({ ...prev, [row.key]: { type: 'dash' } }))
                                }
                                className={`inline-flex items-center gap-[0.2vw] px-[0.55vw] py-[0.24vw] rounded-[0.35vw] text-[0.7vw] font-medium transition cursor-pointer ${
                                  mode === 'dash'
                                    ? 'bg-white text-slate-800 shadow-xs'
                                    : 'text-slate-500 hover:text-slate-800'
                                }`}
                              >
                                <Minus className="w-[0.75vw] h-[0.75vw]" />
                                <span>Excluded</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setComparisonValues((prev) => ({
                                    ...prev,
                                    [row.key]: mode === 'text' ? textVal : 'Plan-based'
                                  }))
                                }
                                className={`px-[0.55vw] py-[0.24vw] rounded-[0.35vw] text-[0.7vw] font-medium transition cursor-pointer ${
                                  mode === 'text'
                                    ? 'bg-white text-[#F05338] shadow-xs'
                                    : 'text-slate-500 hover:text-slate-800'
                                }`}
                              >
                                Custom
                              </button>
                            </div>
                            {mode === 'text' && (
                              <input
                                type="text"
                                value={textVal}
                                onChange={(e) =>
                                  setComparisonValues((prev) => ({ ...prev, [row.key]: e.target.value }))
                                }
                                placeholder="Custom label..."
                                className="w-[9.5vw] px-[0.6vw] py-[0.26vw] bg-white border-[1.5px] border-slate-300 rounded-[0.45vw] text-[0.72vw] text-slate-800 focus:outline-none focus:border-[#F05338]"
                              />
                            )}
                          </div>
                        </div>
                      );
                    })}
                    {activeRows.length === 0 && (
                      <div className="py-[3vw] text-center text-[0.76vw] text-slate-400">
                        No matching rows found.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}
          </div>
        </div>
      </form>
    );
  };

  return (
    <div className="w-full flex flex-col font-sans select-none">
      {selectedPlan ? renderPlanDetail() : renderPlansList()}
    </div>
  );
}
