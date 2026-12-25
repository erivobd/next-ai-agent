import React from 'react';
import { Check } from 'lucide-react';
import { EDITING_STYLES } from '../remotion/styles/registry';

interface StyleGalleryProps {
  selectedId: string;
  onSelect: (id: string) => void;
  layout?: 'grid' | 'strip';
}

const PREVIEW_META: Record<string, { bg: string; cardBg: string; text: string; accent: string; sample: string; bnName: string }> = {
  'bizgist-editorial': { bg: 'linear-gradient(160deg,#26313A,#080B0D)', cardBg: 'rgba(0,0,0,0.0)', text: '#FFFFFF', accent: '#EAB308', sample: 'সময় মাত্র ৪ মাস', bnName: 'বিজগিস্ট ডকু' },
  'poster-collage': { bg: 'linear-gradient(160deg,#991B1B,#560909)', cardBg: '#F6F0DF', text: '#111111', accent: '#DC2626', sample: '৩০ দিনে বই পড়ার অভ্যাস', bnName: 'পোস্টার কোলাজ' },
  'editorial-vox': { bg: 'linear-gradient(160deg,#1E293B,#020617)', cardBg: '#FAF8F2', text: '#0F172A', accent: '#FACC15', sample: 'আসল সত্যটা কী?', bnName: 'সেকেন্ড লুক এডিটোরিয়াল' },
  'dark-tech': { bg: 'linear-gradient(160deg,#0F2942,#02040A)', cardBg: '#0F172A', text: '#F8FAFC', accent: '#06B6D4', sample: 'AI কীভাবে কাজ করে?', bnName: 'ডার্ক টেক / AI' },
  'minimal-swiss': { bg: '#F4F4F0', cardBg: '#FFFFFF', text: '#111111', accent: '#E11D48', sample: 'কম জিনিস, বেশি জীবন', bnName: 'সুইস মিনিমাল' },
  'neon-cyber': { bg: 'linear-gradient(160deg,#3B0764,#05020A)', cardBg: '#120824', text: '#FAF5FF', accent: '#E879F9', sample: 'রাতের শহরে নতুন ক্যাফে', bnName: 'নিয়ন নাইট' },
  'newspaper-archive': { bg: 'linear-gradient(160deg,#E7DCC6,#B8A482)', cardBg: '#F6EFE0', text: '#1C1917', accent: '#991B1B', sample: 'বিশেষ প্রতিবেদন ১৯৭১', bnName: 'খবরের কাগজ' },
  'kinetic-gold': { bg: 'linear-gradient(160deg,#272219,#050504)', cardBg: '#14120E', text: '#FAF7F0', accent: '#D4AF37', sample: 'সময়ের সেরা উপহার', bnName: 'ব্ল্যাক গোল্ড' },
  'chalkboard-edu': { bg: 'linear-gradient(160deg,#1E4638,#0A1813)', cardBg: '#0D1F19', text: '#F8FAF8', accent: '#FACC15', sample: 'আকাশ নীল কেন?', bnName: 'ব্ল্যাকবোর্ড' },
  'whiteboard-clean': { bg: 'linear-gradient(160deg,#FFFFFF,#EEF2FF)', cardBg: '#FFFFFF', text: '#0F172A', accent: '#4F46E5', sample: 'ছোট ব্যবসা বড় করবেন যেভাবে', bnName: 'হোয়াইটবোর্ড' },
  'kinetic-pop': { bg: 'linear-gradient(160deg,#312E81,#4C1D95)', cardBg: '#FFFFFF', text: '#0F172A', accent: '#F97316', sample: 'ছুটির ঘণ্টা!', bnName: 'ক্রিয়েটর পপ' },
};

export const StyleGallery: React.FC<StyleGalleryProps> = ({ selectedId, onSelect, layout = 'grid' }) => {
  const isStrip = layout === 'strip';
  return (
    <div className={isStrip ? 'flex gap-2.5 overflow-x-auto pb-1 no-scrollbar w-full' : 'grid grid-cols-2 sm:grid-cols-3 gap-3 mt-3'}>
      {EDITING_STYLES.map((style) => {
        const meta = PREVIEW_META[style.id] || PREVIEW_META['poster-collage'];
        const active = selectedId === style.id;
        return (
          <button
            key={style.id}
            type="button"
            onClick={() => onSelect(style.id)}
            className={`text-left rounded-2xl overflow-hidden border bg-[#09221B] transition-all duration-200 ${isStrip ? 'w-32 shrink-0' : ''} ${active ? 'border-[#D9F91A] ring-2 ring-[#D9F91A]/40' : 'border-[#163D31] hover:border-[#2A6854]'} ${isStrip ? 'hover:-translate-y-0.5' : 'hover:-translate-y-1'}`}
          >
            <div className={`relative ${isStrip ? 'h-20 p-2' : 'h-32 p-3'} flex items-center justify-center`} style={{ background: meta.bg }}>
              {active && (
                <div className="absolute top-2 right-2 w-5 h-5 rounded-full bg-[#D9F91A] text-[#061A14] flex items-center justify-center shadow">
                  <Check className="w-3 h-3 stroke-[3]" />
                </div>
              )}
              <div className="w-full rounded-md px-2 py-2 text-center shadow-md" style={{ backgroundColor: meta.cardBg, color: meta.text, borderTop: `3px solid ${meta.accent}` }}>
                <div className={`${isStrip ? 'text-[9px]' : 'text-[11px]'} font-black leading-snug`}>{meta.sample}</div>
              </div>
            </div>
            <div className={isStrip ? 'p-2' : 'p-2.5'}>
              <div className="text-xs font-bold text-white truncate">{meta.bnName}</div>
              <div className="text-[10px] text-[#8BA89E] truncate mt-0.5">{style.badge}</div>
            </div>
          </button>
        );
      })}
    </div>
  );
};
