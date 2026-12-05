import React from 'react';
import MobileLayout1 from './MobileLayouts/MobileLayout1';

const MobileLayoutRenderer = ({ activeLayout = 1, ...props }) => {
    return <MobileLayout1 activeLayout={activeLayout} {...props} />;
};

export default MobileLayoutRenderer;
