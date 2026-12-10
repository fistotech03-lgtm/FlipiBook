import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Icon } from '@iconify/react';
import InvoiceModal from '../InvoiceModal';

const CONFETTI_COLORS = ['#22c55e', '#4ade80', '#86efac', '#16a34a', '#facc15', '#ec5137'];

const formatDateShort = (dateInput) => {
  const d = dateInput ? new Date(dateInput) : new Date();
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
};

const formatCurrency = (val) =>
  Number(val || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

const CelebrationConfettiCanvas = () => {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId;
    let width = (canvas.width = canvas.parentElement?.clientWidth || window.innerWidth);
    let height = (canvas.height = canvas.parentElement?.clientHeight || 560);

    const handleResize = () => {
      if (!canvas.parentElement) return;
      width = canvas.width = canvas.parentElement.clientWidth;
      height = canvas.height = canvas.parentElement.clientHeight;
    };
    window.addEventListener('resize', handleResize);

    const originX = width / 2;
    const originY = 90;

    // Create 90 physics-driven confetti particles (burst + gentle rain)
    const particles = Array.from({ length: 90 }, (_, i) => {
      const isBurst = i < 55;
      const angle = isBurst
        ? -Math.PI + Math.random() * Math.PI * 2
        : Math.PI / 2 + (Math.random() - 0.5) * 0.6;
      const speed = isBurst ? 3.5 + Math.random() * 8.5 : 1.2 + Math.random() * 2.5;

      return {
        x: isBurst ? originX + (Math.random() - 0.5) * 40 : Math.random() * width,
        y: isBurst ? originY + (Math.random() - 0.5) * 20 : -20 - Math.random() * 140,
        vx: isBurst ? Math.cos(angle) * speed * 1.45 : (Math.random() - 0.5) * 1.6,
        vy: isBurst ? Math.sin(angle) * speed - 3.5 : speed,
        w: 6 + Math.random() * 6,
        h: 4 + Math.random() * 8,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        rotation: Math.random() * Math.PI * 2,
        rotationSpeed: (Math.random() - 0.5) * 0.16,
        tiltAngle: Math.random() * Math.PI,
        tiltSpeed: 0.05 + Math.random() * 0.08,
        gravity: isBurst ? 0.14 : 0.06,
        drag: isBurst ? 0.975 : 0.992,
        alpha: 1,
        shape: i % 4 === 0 ? 'circle' : i % 3 === 0 ? 'ribbon' : 'rect'
      };
    });

    const startTime = performance.now();

    const render = (now) => {
      const elapsed = (now - startTime) / 1000;
      ctx.clearRect(0, 0, width, height);

      let activeCount = 0;

      for (const p of particles) {
        p.vx *= p.drag;
        p.vy = p.vy * p.drag + p.gravity;
        p.x += p.vx + Math.sin(p.tiltAngle) * 0.6;
        p.y += p.vy;
        p.rotation += p.rotationSpeed;
        p.tiltAngle += p.tiltSpeed;

        if (elapsed > 2.2) {
          p.alpha = Math.max(0, p.alpha - 0.014);
        }

        if (p.alpha > 0.01 && p.y < height + 40) {
          activeCount++;
          ctx.save();
          ctx.globalAlpha = p.alpha;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          ctx.scale(1, Math.cos(p.tiltAngle));
          ctx.fillStyle = p.color;

          if (p.shape === 'circle') {
            ctx.beginPath();
            ctx.arc(0, 0, p.w * 0.42, 0, Math.PI * 2);
            ctx.fill();
          } else if (p.shape === 'ribbon') {
            ctx.fillRect(-p.w * 0.35, -p.h * 0.8, p.w * 0.7, p.h * 1.6);
          } else {
            ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          }
          ctx.restore();
        }
      }

      if (activeCount > 0 && elapsed < 5.5) {
        animationFrameId = requestAnimationFrame(render);
      } else {
        ctx.clearRect(0, 0, width, height);
      }
    };

    animationFrameId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-x-0 top-0 w-full h-[620px] z-30"
    />
  );
};

const PaymentSuccessView = ({
  plan,
  plans = [],
  billingCycle = 'monthly',
  pricingSummary,
  paymentResult,
  userEmail
}) => {
  const navigate = useNavigate();
  const [isInvoiceOpen, setIsInvoiceOpen] = useState(false);

  const isAnnual = billingCycle === 'yearly';

  const receiptData = useMemo(() => {
    const tx = paymentResult?.transaction || {};
    const sub = paymentResult?.subscription || {};

    const startDate = sub.startDate ? new Date(sub.startDate) : new Date();
    const endDate = sub.endDate
      ? new Date(sub.endDate)
      : new Date(new Date(startDate).setMonth(startDate.getMonth() + (isAnnual ? 12 : 1)));

    const invoiceNo =
      tx.invoiceNumber || `INV-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const transactionId =
      tx.gatewayTransactionId ||
      tx._id?.slice(-8)?.toUpperCase() ||
      `TX${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

    const amountExclGst = tx.subtotalAmount ?? pricingSummary?.planPrice ?? 0;
    const gstAmount = tx.gstAmount ?? pricingSummary?.gstAmount ?? 0;
    const totalPaid = tx.amount ?? pricingSummary?.totalPayable ?? amountExclGst + gstAmount;

    return {
      invoiceNo,
      transactionId,
      validity: `${formatDateShort(startDate)} - ${formatDateShort(endDate)}`,
      amountExclGst,
      gstAmount,
      totalPaid
    };
  }, [paymentResult, pricingSummary, isAnnual]);

  const planTierKey = useMemo(() => {
    const name = String(plan?.name || '').toLowerCase();
    if (name.includes('diamond') || name.includes('pro')) return 'pro';
    if (name.includes('gold') || name.includes('premium')) return 'premium';
    if (name.includes('silver') || name.includes('basic')) return 'basic';
    return 'free';
  }, [plan]);

  return (
    <div className="relative min-h-full bg-white overflow-hidden py-10 px-4 sm:px-6 flex flex-col items-center justify-center">
      {/* 60fps Canvas Celebration Confetti */}
      <CelebrationConfettiCanvas />

      {/* Main Content */}
      <div className="relative z-10 w-full max-w-[788px] mx-auto flex flex-col items-center text-center">
        {/* Green Checkmark Badge with Sparkles */}
        <motion.div
          initial={{ scale: 0.35, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 280, damping: 18 }}
          className="relative mb-5"
        >
          <span className="absolute -top-1 -left-3 text-[#22c55e] text-xs font-bold">✦</span>
          <span className="absolute top-2 -right-3 text-[#facc15] text-xs font-bold">✦</span>
          <span className="absolute -bottom-1 right-1 text-[#4ade80] text-[10px] font-bold">●</span>
          <div className="w-[88px] h-[88px] rounded-full bg-emerald-50 flex items-center justify-center">
            <div className="w-[64px] h-[64px] rounded-full bg-emerald-100/90 flex items-center justify-center">
              <div className="w-[46px] h-[46px] rounded-full bg-[#4ade80] text-white flex items-center justify-center shadow-sm">
                <Icon icon="lucide:check" className="w-6 h-6 stroke-[3]" />
              </div>
            </div>
          </div>
        </motion.div>

        {/* Title & Subtitle */}
        <motion.div
          initial={{ y: 12, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.15, duration: 0.4 }}
          className="mb-8"
        >
          <h1 className="text-[28px] sm:text-[34px] font-bold text-black tracking-tight leading-tight">
            Payment Successful
          </h1>
          <p className="text-xs sm:text-sm text-gray-600 max-w-[560px] mx-auto mt-2.5 leading-relaxed">
            Your payment was successful, and your {plan?.name || 'selected'} subscription is now active. Start exploring premium features and bring your ideas to life with FlipiBook.
          </p>
        </motion.div>

        {/* Printer Machine Slot + Sliding Receipt */}
        <div className="relative w-full max-w-[788px]">
          {/* Printer Slot Base */}
          <div
            className="relative z-10 w-full h-[42px] rounded-[12px] bg-[#F3F3F3] overflow-hidden"
            style={{
              boxShadow: 'inset 0 4px 6px rgba(0, 0, 0, 0.18)'
            }}
          />

          {/* Smooth Top Shadow Overlay (blends slot + emerging paper top seamlessly) */}
          <div
            className="pointer-events-none absolute top-0 inset-x-0 h-[24px] rounded-t-[12px] z-30"
            style={{
              background:
                'linear-gradient(180deg, rgba(0, 0, 0, 0.16) 0%, rgba(0, 0, 0, 0.06) 50%, rgba(0, 0, 0, 0) 100%)'
            }}
          />

          {/* Receipt Clipping Area starting 6px below top of slot */}
          <div className="relative z-20 -mt-[34px] mx-auto w-[89.3%] max-w-[704px] overflow-hidden pb-3">
            <motion.div
              initial={{ y: '-102%' }}
              animate={{ y: 0 }}
              transition={{ delay: 0.25, duration: 2.6, ease: [0.22, 0.85, 0.32, 1] }}
            >
              {/* Top Notched Ticket Header with Fade-out Gradient */}
              <svg
                viewBox="0 0 704 65"
                className="w-full block"
                preserveAspectRatio="none"
              >
                <defs>
                  <linearGradient id="receiptTopFade" x1="352" y1="0" x2="352" y2="65" gradientUnits="userSpaceOnUse">
                    <stop offset="0" stopColor="#FFFFFF" stopOpacity="0" />
                    <stop offset="0.28" stopColor="#FFFFFF" stopOpacity="1" />
                    <stop offset="1" stopColor="#FFFFFF" stopOpacity="1" />
                  </linearGradient>
                </defs>
                <path
                  d="M0 65H704V52L684 32L704 12V0H0V12L20 32L0 52V65Z"
                  fill="url(#receiptTopFade)"
                />
                {/* Left & Right crisp edge lines (fading in below the slot shadow) */}
                <path
                  d="M0.5 12L20.5 32L0.5 52V65M703.5 12L683.5 32L703.5 52V65"
                  stroke="#E5E7EB"
                  strokeWidth="1"
                  fill="none"
                />
                {/* Perforation Tear Line across the notches */}
                <line
                  x1="22"
                  y1="32"
                  x2="682"
                  y2="32"
                  stroke="#E5E7EB"
                  strokeWidth="1.2"
                  strokeDasharray="5 5"
                />
              </svg>

              {/* Main White Receipt Body */}
              <div className="bg-white border-x border-gray-200/80 px-6 sm:px-7 pt-2 pb-5 -mt-[1px]">
                {/* Payment Receipt Header */}
                <div className="flex items-center justify-between mb-5">
                  <span className="text-sm font-semibold text-gray-900">
                    Payment Receipt
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsInvoiceOpen(true)}
                    className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-[#005EFF] hover:text-blue-700 underline underline-offset-4 cursor-pointer"
                  >
                    <span>View Invoice</span>
                    <Icon icon="lucide:file-check-2" className="w-4 h-4 text-[#005EFF]" />
                  </button>
                </div>

                {/* 2-Column Receipt Details */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 text-left">
                  {/* Left Side */}
                  <div className="sm:col-span-5 sm:border-r sm:border-gray-200/80 sm:pr-5 flex flex-col justify-between gap-4 min-w-0">
                    <div>
                      <p className="text-base font-bold text-gray-900">Payment Invoice</p>
                      <p className="text-xs text-gray-500 mt-0.5">Subscription Purchase</p>
                      <span className="inline-flex items-center gap-1.5 mt-3 px-3 py-1 rounded-full bg-[#E8F8EE] text-[#16A34A] text-xs font-semibold">
                        <Icon icon="lucide:check-circle-2" className="w-3.5 h-3.5 text-[#22C55E]" />
                        <span>Paid</span>
                      </span>
                    </div>

                    <div className="space-y-1.5 text-xs pt-2 min-w-0">
                      <div className="flex items-center justify-between gap-2 min-w-0">
                        <span className="text-gray-400 shrink-0">Invoice No</span>
                        <span className="font-semibold text-gray-900 truncate" title={receiptData.invoiceNo}>
                          {receiptData.invoiceNo}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 min-w-0">
                        <span className="text-gray-400 shrink-0">Transaction ID</span>
                        <span className="font-semibold text-gray-900 truncate" title={receiptData.transactionId}>
                          {receiptData.transactionId}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Right Side */}
                  <div className="sm:col-span-7 space-y-2.5 text-xs sm:pl-2 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-gray-400">Plan</span>
                      <span className="font-semibold text-gray-900">
                        {plan?.name || 'Plan'} ({isAnnual ? 'Annual' : 'Monthly'})
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-gray-400">Validity</span>
                      <span className="font-semibold text-gray-900">{receiptData.validity}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-gray-400">Amount (Excl. GST)</span>
                      <span className="font-semibold text-gray-900">
                        ₹{formatCurrency(receiptData.amountExclGst)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-gray-400">GST (18%)</span>
                      <span className="font-semibold text-gray-900">
                        ₹{formatCurrency(receiptData.gstAmount)}
                      </span>
                    </div>

                    <div className="pt-3 mt-2 border-t border-gray-100 flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-gray-900">Total Paid</span>
                      <span className="text-lg font-bold text-[#EC5137]">
                        ₹{formatCurrency(receiptData.totalPaid)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Serrated Zigzag Bottom Edge with blurred drop shadow (top shadow clipped) */}
              <div style={{ clipPath: 'inset(0px -24px -24px -24px)' }}>
                <svg
                  viewBox="0 0 704 12"
                  className="w-full block -mt-[1px] overflow-visible"
                  preserveAspectRatio="none"
                  style={{ filter: 'drop-shadow(0 4px 5px rgba(0, 0, 0, 0.15))' }}
                >
                  <polygon
                    fill="white"
                    points="0,0 704,0 704,1 684.5,11 666,1 647.5,11 629,1 610.5,11 592,1 573.5,11 555,1 536.5,11 518,1 499.5,11 481,1 462.5,11 444,1 425.5,11 407,1 388.5,11 370,1 351.5,11 333,1 314.5,11 296,1 277.5,11 259,1 240.5,11 222,1 203.5,11 185,1 166.5,11 148,1 129.5,11 111,1 92.5,11 74,1 55.5,11 37,1 18.5,11 0,1"
                  />
                  <polyline
                    fill="none"
                    stroke="#E5E7EB"
                    strokeWidth="1"
                    points="0,0 0,1 18.5,11 37,1 55.5,11 74,1 92.5,11 111,1 129.5,11 148,1 166.5,11 185,1 203.5,11 222,1 240.5,11 259,1 277.5,11 296,1 314.5,11 333,1 351.5,11 370,1 388.5,11 407,1 425.5,11 444,1 462.5,11 481,1 499.5,11 518,1 536.5,11 555,1 573.5,11 592,1 610.5,11 629,1 647.5,11 666,1 684.5,11 704,1 704,0"
                  />
                </svg>
              </div>
            </motion.div>
          </div>
        </div>

        {/* Action Buttons */}
        <motion.div
          initial={{ y: 14, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 1.8, duration: 0.45 }}
          className="mt-6 flex flex-wrap items-center justify-center gap-3 w-full max-w-[440px]"
        >
          <button
            type="button"
            onClick={() => setIsInvoiceOpen(true)}
            className="flex-1 min-w-[170px] h-[40px] px-4 rounded-lg bg-white hover:bg-gray-50 text-xs sm:text-[13px] font-semibold text-gray-700 shadow-[0_2px_5px_rgba(0,0,0,0.12)] border border-gray-200/80 transition-all inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Icon icon="lucide:download" className="w-3.5 h-3.5 text-gray-600" />
            <span>Download Invoice</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/my-flipbooks')}
            className="flex-1 min-w-[170px] h-[40px] px-4 rounded-lg bg-[#EC5137] hover:bg-[#d94229] text-white text-xs sm:text-[13px] font-semibold shadow-[0_2px_5px_rgba(0,0,0,0.18)] transition-all inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>Go to My Flipbooks</span>
            <Icon icon="lucide:arrow-right" className="w-3.5 h-3.5" />
          </button>
        </motion.div>

        {/* Registered Email Note */}
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 2.0, duration: 0.45 }}
          className="mt-6 inline-flex items-center gap-2 text-xs text-gray-600"
        >
          <Icon icon="lucide:mail" className="w-4 h-4 text-gray-500 shrink-0" />
          <span>
            A copy of your invoice has been sent to your registered email
            {userEmail ? ` (${userEmail})` : ''}.
          </span>
        </motion.p>
      </div>

      {/* Invoice Modal */}
      <InvoiceModal
        isOpen={isInvoiceOpen}
        onClose={() => setIsInvoiceOpen(false)}
        defaultPlan={planTierKey}
        isAnnual={isAnnual}
        plans={plans}
      />
    </div>
  );
};

export default PaymentSuccessView;
