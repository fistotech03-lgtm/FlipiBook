import React from 'react';

/**
 * "Someone is typing" chat bubble: avatar + three animated dots.
 * `avatar` is any node (image/initials) rendered in a round frame.
 */
const TypingBubble = ({ avatar, label = 'typing', className = '' }) => (
  <div className={`flex items-center gap-[0.6vw] ${className}`} aria-live="polite" aria-label={label}>
    {avatar && (
      <div className="w-[2vw] h-[2vw] min-w-[26px] min-h-[26px] rounded-full overflow-hidden flex-shrink-0 bg-gray-100 flex items-center justify-center">
        {avatar}
      </div>
    )}
    <div className="flex items-center gap-[0.25vw] bg-gray-100 border border-gray-200/70 rounded-[1vw] px-[0.9vw] py-[0.65vw]">
      {[0, 150, 300].map((delay) => (
        <span
          key={delay}
          className="block w-[0.45vw] h-[0.45vw] min-w-[6px] min-h-[6px] rounded-full bg-gray-400 animate-bounce"
          style={{ animationDelay: `${delay}ms`, animationDuration: '1s' }}
        />
      ))}
    </div>
  </div>
);

export default TypingBubble;
