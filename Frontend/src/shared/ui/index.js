import React from 'react';
import Dropdown from './Dropdown';
import ToggleSwitch from './ToggleSwitch';
import Slider from './Slider';

export { default as InputField } from './InputField';
export { default as Dropdown } from './Dropdown';
export { default as ToggleSwitch } from './ToggleSwitch';
export { default as Slider } from './Slider';
export { default as HexColorInput, sanitizeHex, toValidHex } from './HexColorInput';
export { default as AlertModal } from './AlertModal';
export { default as CustomScrollbar, resolveScrollbarColors, getScrollbarStyle } from './CustomScrollbar';
export { ToastProvider, useToast } from './CustomToast';
export { ModernToastProvider, useModernToast } from './ModernToast';

export const CustomDropdown = Dropdown;
export const ElementToggle = ToggleSwitch;
export const ElementSlider = Slider;
export const ElementDropdown = (props) => React.createElement(Dropdown, { variant: 'compact', ...props });
export const ElementSelect = ElementDropdown;
export const PremiumDropdown = (props) => React.createElement(Dropdown, { variant: 'compact', width: '9vw', ...props });
