import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { X, CheckCircle2, AlertTriangle, AlertCircle, Info } from 'lucide-react';

const ToastContext = createContext();

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
};

const TOAST_VARIANTS = {
  success: {
    label: 'Success',
    topTint: 'from-emerald-50/70 via-white to-white',
    border: 'border-gray-200/90',
    iconColor: 'text-emerald-600',
    barColor: 'bg-emerald-500',
    icon: <CheckCircle2 className="w-[1.15vw] h-[1.15vw] min-w-[17px] min-h-[17px] stroke-[1.75]" />,
  },
  warning: {
    label: 'Warning',
    topTint: 'from-amber-50/70 via-white to-white',
    border: 'border-gray-200/90',
    iconColor: 'text-amber-500',
    barColor: 'bg-amber-500',
    icon: <AlertTriangle className="w-[1.15vw] h-[1.15vw] min-w-[17px] min-h-[17px] stroke-[1.75]" />,
  },
  error: {
    label: 'Error',
    topTint: 'from-red-50/70 via-white to-white',
    border: 'border-gray-200/90',
    iconColor: 'text-red-500',
    barColor: 'bg-red-500',
    icon: <AlertCircle className="w-[1.15vw] h-[1.15vw] min-w-[17px] min-h-[17px] stroke-[1.75]" />,
  },
  info: {
    label: 'Info',
    topTint: 'from-orange-50/60 via-white to-white',
    border: 'border-gray-200/90',
    iconColor: 'text-[#EC5137]',
    barColor: 'bg-[#EC5137]',
    icon: <Info className="w-[1.15vw] h-[1.15vw] min-w-[17px] min-h-[17px] stroke-[1.75]" />,
  },
};

const AUTO_CLOSE_MS = 2000;

const ToastItem = ({ id, message, title, description, type, onUndo, onClose }) => {
  const [isVisible, setIsVisible] = useState(false);
  const [isBarStarted, setIsBarStarted] = useState(false);
  const [isHovered, setIsHovered] = useState(false);

  const handleClose = useCallback(() => {
    setIsVisible(false);
    setTimeout(() => {
      onClose(id);
    }, 260);
  }, [id, onClose]);

  useEffect(() => {
    const enterTimer = setTimeout(() => {
      setIsVisible(true);
      setIsBarStarted(true);
    }, 15);
    return () => clearTimeout(enterTimer);
  }, []);

  useEffect(() => {
    if (isHovered) return;
    const closeTimer = setTimeout(() => {
      handleClose();
    }, AUTO_CLOSE_MS);
    return () => clearTimeout(closeTimer);
  }, [isHovered, handleClose]);

  const variant = TOAST_VARIANTS[type] || TOAST_VARIANTS.info;
  const heading = title || variant.label;
  const subtext = description || message;

  return (
    <div
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className={`
        relative overflow-hidden mb-[0.75vh] rounded-[0.4vw] border bg-gradient-to-b ${variant.topTint} ${variant.border}
        transition-all duration-300 ease-out transform cursor-default w-full
        ${isVisible ? 'translate-y-0 opacity-100' : '-translate-y-[0.8vh] opacity-0'}
      `}
      role="alert"
    >
      {/* Main Content */}
      <div className="flex items-start gap-[0.75vw] px-[1.1vw] py-[1.35vh]">
        <div className={`shrink-0 mt-[0.15vh] ${variant.iconColor}`}>
          {variant.icon}
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-[clamp(12px,0.84vw,14px)] font-semibold text-gray-900 leading-snug break-words">
            {heading}
          </p>
          {subtext && (
            <p className="text-[clamp(11px,0.75vw,13px)] text-gray-500 font-normal leading-relaxed mt-[0.25vh] break-words">
              {subtext}
            </p>
          )}
          {typeof onUndo === 'function' && (
            <button
              type="button"
              onClick={() => {
                onUndo();
                handleClose();
              }}
              className="mt-[0.8vh] px-[0.7vw] py-[0.35vh] rounded-[0.4vw] border border-gray-200 bg-gray-50 hover:bg-gray-100 text-[clamp(11px,0.74vw,12.5px)] font-medium text-gray-800 transition-colors cursor-pointer"
            >
              Undo
            </button>
          )}
        </div>

        <button
          type="button"
          className="shrink-0 text-gray-400 hover:text-gray-700 p-[0.2vw] rounded-[0.35vw] hover:bg-gray-100 inline-flex items-center justify-center cursor-pointer transition-colors"
          onClick={handleClose}
          aria-label="Close"
        >
          <span className="sr-only">Close</span>
          <X className="w-[0.95vw] h-[0.95vw] min-w-[14px] min-h-[14px]" />
        </button>
      </div>

      {/* Smooth 2s Bottom Progress Bar */}
      <div className="w-full h-[0.24vh] bg-gray-100">
        <div
          className={`h-full ease-linear ${variant.barColor}`}
          style={{
            width: isBarStarted && !isHovered ? '100%' : '0%',
            transitionProperty: 'width',
            transitionDuration: isHovered ? '0ms' : `${AUTO_CLOSE_MS}ms`,
          }}
        />
      </div>
    </div>
  );
};

export const ToastProvider = ({ children }) => {
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((message, type = 'info', options = {}) => {
    const id = Date.now().toString() + Math.random().toString(36).substring(2, 5);
    setToasts((prev) => [...prev, { id, message, type, ...options }]);
  }, []);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }, []);

  const value = {
    showToast: addToast,
    success: (msg, options) => addToast(msg, 'success', options),
    warning: (msg, options) => addToast(msg, 'warning', options),
    error: (msg, options) => addToast(msg, 'error', options),
    info: (msg, options) => addToast(msg, 'info', options),
  };

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="fixed top-[8vh] right-[1.4vw] z-[9999] flex flex-col w-[25vw] min-w-[300px] pointer-events-none overflow-hidden">
        <div className="pointer-events-auto flex flex-col">
          {toasts.map((toast) => (
            <ToastItem
              key={toast.id}
              {...toast}
              onClose={removeToast}
            />
          ))}
        </div>
      </div>
    </ToastContext.Provider>
  );
};
