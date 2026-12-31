import React, { useState } from 'react';
import { ChevronDown, History, RefreshCw } from 'lucide-react';
import SettingsSection from './SettingsSection';
import { DeviceIcon, formatDateTime } from './deviceFormat';

const SHORT_LIST = 4;
const STATUS = {
  current: ['Current Session', 'bg-[#DCFCE7] text-[#15803D]'],
  failed: ['Failed', 'bg-[#FEE2E2] text-[#DC2626]'],
  new_device: ['New Device', 'bg-[#DBEAFE] text-[#1D4ED8]'],
  active: ['Active', 'bg-[#DCFCE7] text-[#15803D]'],
  ended: ['Completed', 'bg-gray-100 text-gray-600']
};
const columns = 'grid grid-cols-[1.4fr_1.2fr_1.3fr_1fr_1fr_0.9fr] gap-[1vw] items-center px-[1.2vw]';

export default function LoginActivitySection({ activities, isLoading, error, onRefresh, onResetPassword }) {
  const [isExpanded, setIsExpanded] = useState(false);
  const shown = isExpanded ? activities : activities.slice(0, SHORT_LIST);

  const renderAction = (activity) => {
    if (activity.isCurrent) return 'Current device';
    if (activity.status !== 'failed') return activity.status === 'ended' ? 'Completed' : 'Signed in';
    return (
      <button type="button" onClick={onResetPassword} className="text-[#DC2626] hover:underline font-medium cursor-pointer">
        Not you?
      </button>
    );
  };

  return (
    <SettingsSection
      icon={History}
      title="Recent Login Activities"
      description="Your recent sign-in attempts, security events and device logins"
      action={
        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          aria-label="Refresh login activities"
          title="Refresh"
          className="p-[0.35vw] text-gray-500 hover:text-gray-800 hover:bg-gray-100 rounded-[0.4vw] transition-colors cursor-pointer"
        >
          <RefreshCw className={`w-[0.95vw] h-[0.95vw] ${isLoading ? 'animate-spin' : ''}`} />
        </button>
      }
    >
      <div role="table" className="border border-gray-200/80 rounded-[0.75vw] overflow-hidden text-[0.76vw]">
        <div role="row" className={`${columns} bg-[#f8f9fa] border-b border-gray-200 py-[0.75vw] font-semibold text-gray-700`}>
          {['Device', 'Location', 'Date & Time', 'IP Address', 'Status', 'Action'].map((title) => (
            <div key={title} role="columnheader" className="last:text-right">{title}</div>
          ))}
        </div>
        {activities.length === 0 ? (
          <p className="py-[2vw] text-center text-gray-500">
            {error || (isLoading ? 'Loading activities...' : 'No recent login records found.')}
          </p>
        ) : (
          <div className="divide-y divide-gray-100">
            {shown.map((activity) => {
              const [label, color] = STATUS[activity.isCurrent ? 'current' : activity.status];
              return (
                <div key={activity.id} role="row" className={`${columns} py-[0.8vw] text-gray-600`}>
                  <div role="cell" className="flex items-center gap-[0.6vw] font-semibold text-gray-800 min-w-0">
                    <DeviceIcon system={activity.operatingSystem} />
                    <span className="truncate">{activity.browser} on {activity.operatingSystem}</span>
                  </div>
                  <div role="cell" className="truncate">{activity.location}</div>
                  <div role="cell">{formatDateTime(activity.loginTime)}</div>
                  <div role="cell" className="truncate">{activity.ipAddress}</div>
                  <div role="cell">
                    <span className={`${color} text-[0.7vw] font-medium px-[0.75vw] py-[0.2vw] rounded-full whitespace-nowrap`}>{label}</span>
                  </div>
                  <div role="cell" className="text-right text-gray-500">{renderAction(activity)}</div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      {activities.length > SHORT_LIST && (
        <button
          type="button"
          onClick={() => setIsExpanded(!isExpanded)}
          className="mx-auto mt-[1vw] flex items-center gap-[0.3vw] text-gray-600 hover:text-gray-900 text-[0.78vw] font-medium cursor-pointer"
        >
          <span>{isExpanded ? 'View Less' : 'View More'}</span>
          <ChevronDown className={`w-[0.9vw] h-[0.9vw] transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
        </button>
      )}
    </SettingsSection>
  );
}
