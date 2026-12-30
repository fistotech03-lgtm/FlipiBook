import React from 'react';
import { Icon } from '@iconify/react';

const DEVICE_ICONS = [
  [/windows/i, 'uim:windows', 'text-[#0078D4]'],
  [/mac|ios|ipados/i, 'ant-design:apple-filled', 'text-gray-900'],
  [/android/i, 'ant-design:android-filled', 'text-[#3DDC84]'],
  [/linux/i, 'logos:linux-tux', '']
];

export function DeviceIcon({ system }) {
  const [, icon, color] = DEVICE_ICONS.find(([pattern]) => pattern.test(system)) || [null, 'solar:laptop-bold', 'text-gray-600'];
  return <Icon icon={icon} className={`w-[1.6vw] h-[1.6vw] shrink-0 ${color}`} />;
}

export const formatDateTime = (value) => {
  const date = new Date(value);
  return `${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} - ${date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`;
};

/** A sign-in lasts at most 12 hours, so minutes and hours are enough. */
export const formatTimeAgo = (value) => {
  const minutes = Math.floor((Date.now() - new Date(value)) / 60000);
  if (minutes < 5) return 'just now';
  if (minutes < 60) return `${minutes} mins ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours} hour${hours === 1 ? '' : 's'} ago`;
};
