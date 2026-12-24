import React from 'react';
import {
  AlertTriangle, BatteryLow, Bell, BookOpen, Bot, Brain, Calendar, Camera, Car,
  CheckCircle2, Clock, Coffee, CreditCard, DollarSign, Dumbbell, Flame, Frown,
  Gift, Globe, Heart, HelpCircle, Home, Laptop, Lightbulb, Lock, Mail,
  MessageCircle, Mic, Moon, Music, Plane, Rocket, Search, ShieldCheck,
  Smartphone, Smile, Sparkles, Star, Sun, Target, ThumbsUp, TrendingDown,
  TrendingUp, Trophy, Users, Video, Wallet, Wifi, XCircle, Zap,
  type LucideIcon,
} from 'lucide-react';

const ICON_MAP: Record<string, LucideIcon> = {
  'triangle-alert': AlertTriangle, 'alert-triangle': AlertTriangle,
  'battery-low': BatteryLow, bell: Bell, 'book-open': BookOpen, bot: Bot,
  brain: Brain, calendar: Calendar, camera: Camera, car: Car,
  'circle-check': CheckCircle2, 'check-circle': CheckCircle2, clock: Clock,
  coffee: Coffee, 'credit-card': CreditCard, money: DollarSign,
  'dollar-sign': DollarSign, dumbbell: Dumbbell, flame: Flame, frown: Frown,
  gift: Gift, globe: Globe, earth: Globe, heart: Heart,
  'circle-help': HelpCircle, house: Home, home: Home, laptop: Laptop,
  lightbulb: Lightbulb, lock: Lock, mail: Mail, 'message-circle': MessageCircle,
  mic: Mic, moon: Moon, music: Music, plane: Plane, rocket: Rocket,
  search: Search, 'shield-check': ShieldCheck, smartphone: Smartphone,
  phone: Smartphone, smile: Smile, sparkles: Sparkles, star: Star, sun: Sun,
  target: Target, 'thumbs-up': ThumbsUp, 'trending-down': TrendingDown,
  'trending-up': TrendingUp, trophy: Trophy, users: Users, video: Video,
  wallet: Wallet, 'piggy-bank': Wallet, wifi: Wifi, 'circle-x': XCircle, zap: Zap,
};

type BrandBadge = { color: string; emblem: string };

export const BRAND_BADGES: Record<string, BrandBadge> = {
  youtube: { color: '#FF0000', emblem: '▶' },
  facebook: { color: '#1877F2', emblem: 'f' },
  instagram: { color: '#E4405F', emblem: 'IG' },
  tiktok: { color: '#111111', emblem: 'TT' },
  whatsapp: { color: '#25D366', emblem: 'WA' },
  chatgpt: { color: '#10A37F', emblem: 'AI' },
  gemini: { color: '#4285F4', emblem: '✦' },
  claude: { color: '#D97757', emblem: 'C' },
  google: { color: '#4285F4', emblem: 'G' },
  bkash: { color: '#E2136E', emblem: 'bK' },
  nagad: { color: '#F6921E', emblem: 'নগদ' },
  canva: { color: '#00C4CC', emblem: 'Ca' },
  github: { color: '#181717', emblem: 'GH' },
  telegram: { color: '#26A5E4', emblem: 'TG' },
  messenger: { color: '#0084FF', emblem: 'M' },
};

export const DynamicIcon: React.FC<{
  name?: string;
  size?: number;
  color?: string;
  strokeWidth?: number;
}> = ({ name, size = 48, color = '#111111', strokeWidth = 2.4 }) => {
  const key = (name || '').toLowerCase().trim();
  const brand = BRAND_BADGES[key];
  if (brand) {
    return (
      <span
        role="img"
        aria-label={key}
        style={{
          display: 'inline-flex',
          flex: '0 0 auto',
          alignItems: 'center',
          justifyContent: 'center',
          width: size,
          height: size,
          borderRadius: size * 0.24,
          backgroundColor: brand.color,
          color: '#FFFFFF',
          fontSize: Math.max(10, size * (brand.emblem.length > 2 ? 0.32 : 0.48)),
          fontWeight: 800,
          lineHeight: 1,
          letterSpacing: '-0.04em',
          fontFamily: 'Arial, sans-serif',
          boxSizing: 'border-box',
        }}
      >
        {brand.emblem}
      </span>
    );
  }
  const IconComp = ICON_MAP[key] || Sparkles;
  return <IconComp size={size} color={color} strokeWidth={strokeWidth} />;
};
