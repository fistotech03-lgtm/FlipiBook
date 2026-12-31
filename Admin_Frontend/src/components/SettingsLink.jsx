import React from 'react';
import { NavLink } from 'react-router-dom';
import { SlidersHorizontal } from 'lucide-react';
import { useAdmin } from '../context/AdminContext';

/** "Settings" at the bottom of a sidebar, with a dot when a new password is recommended. */
export default function SettingsLink({ to }) {
  const { adminUser } = useAdmin();

  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        `w-full flex items-center gap-[0.75vw] px-[0.85vw] py-[0.55vw] rounded-[0.5vw] transition-all text-[0.875vw] cursor-pointer select-none ${isActive
          ? 'bg-[#2c3749] text-white font-medium shadow-xs'
          : 'text-gray-300 hover:bg-[#1e2738] hover:text-white font-normal'
        }`
      }
    >
      <SlidersHorizontal className="w-[1.15vw] h-[1.15vw] shrink-0" strokeWidth={1.8} />
      <span>Settings</span>
      {adminUser?.mustChangePassword && (
        <span
          role="img"
          aria-label="New password recommended"
          title="New password recommended"
          className="ml-auto w-[0.5vw] h-[0.5vw] rounded-full bg-amber-400"
        />
      )}
    </NavLink>
  );
}
