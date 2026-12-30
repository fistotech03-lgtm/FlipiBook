import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';

/**
 * While there are unsaved changes, asks before a link inside the app or a tab close loses them.
 * `askToLeave(leave)` should show the question and call `leave` when the person agrees.
 */
export default function useUnsavedChangesGuard(hasChanges, askToLeave) {
  const navigate = useNavigate();
  const askRef = useRef(askToLeave);
  useEffect(() => {
    askRef.current = askToLeave;
  });

  useEffect(() => {
    if (!hasChanges) return undefined;

    const handleUnload = (event) => event.preventDefault();
    const handleClick = (event) => {
      const link = event.target.closest?.('a[href]');
      const opensElsewhere = event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || link?.target === '_blank';
      if (!link || opensElsewhere || link.origin !== window.location.origin) return;
      if (link.pathname === window.location.pathname) return;
      event.preventDefault();
      event.stopPropagation();
      askRef.current(() => navigate(link.pathname + link.search + link.hash));
    };

    window.addEventListener('beforeunload', handleUnload);
    document.addEventListener('click', handleClick, true);
    return () => {
      window.removeEventListener('beforeunload', handleUnload);
      document.removeEventListener('click', handleClick, true);
    };
  }, [hasChanges, navigate]);
}
