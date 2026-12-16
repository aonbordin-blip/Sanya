import React, { useState } from 'react';
import { Check, Copy, ExternalLink, RefreshCw } from 'lucide-react';
import { RTDB_RULES_CONSOLE_URL, RTDB_RULES_JSON } from '../lib/rtdbRulesText';

interface RtdbPermissionGuideProps {
  onRetry?: () => void;
}

export const RtdbPermissionGuide: React.FC<RtdbPermissionGuideProps> = ({ onRetry }) => {
  const [copied, setCopied] = useState(false);

  const handleCopyRules = () => {
    void navigator.clipboard.writeText(RTDB_RULES_JSON);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div className="mt-2.5 pt-2.5 border-t border-red-200/80 flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={handleCopyRules}
        className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-xl bg-red-800 text-white text-xs font-semibold hover:bg-red-900 transition-colors cursor-pointer"
      >
        {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
        {copied ? 'คัดลอก Rules แล้ว' : 'คัดลอกโค้ด database.rules.json'}
      </button>
      <a
        href={RTDB_RULES_CONSOLE_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-xl bg-white text-red-900 border border-red-200 text-xs font-semibold hover:bg-red-50 transition-colors"
      >
        <ExternalLink className="w-3.5 h-3.5" />
        เปิด Firebase Console (Rules)
      </a>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-xl bg-white/80 text-red-900 border border-red-200 text-xs font-semibold hover:bg-white transition-colors cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          เชื่อมต่อใหม่
        </button>
      )}
    </div>
  );
};
