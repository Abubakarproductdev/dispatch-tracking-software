/** What the app asks the AI about one load, and what it keeps of the answer. */
import type { EquipmentType } from '@/types/load';
import type { LatLon, TruckKind } from '@/types/trip';

export type AiPartId = 'fit' | 'profit' | 'market';
export type AiVerdict = 'pass' | 'caution' | 'fail' | 'unknown';
export interface AiPlace { city: string; state: string; at: LatLon | null }

/** Only towns, numbers and the app's own answers. No names, phones, street addresses, load numbers or notes. */
export interface AiAsk {
  from: AiPlace | null;
  to: AiPlace | null;
  /** More pickups and deliveries in between. */
  between: AiPlace[];
  equipment: EquipmentType | null;
  kind: TruckKind;
  /** 1 to 12, the month of the pickup. */
  month: number;
  /** Short lines the app knows for sure, with where each one comes from. */
  known: { text: string; from: 'you' | 'app' | 'route'; /** Serious enough to make a good load a Maybe. */ heavy?: true }[];
  way: { line: LatLon[]; states: string[]; stateMiles?: Record<string, number> } | null;
  /** What the rules of the app answered. */
  rules: Record<AiPartId, { verdict: AiVerdict; checks: { verdict: AiVerdict; text: string }[] }>;
}

export interface AiSource { name: string; href?: string }
export interface AiPoint {
  kind: 'good' | 'risk' | 'tip';
  text: string;
  sources: AiSource[];
}
export interface AiPart { verdict: AiVerdict; summary: string; points: AiPoint[] }

/** Saved on the load, so opening it again costs no question. */
export interface AiAnswer {
  /** Made from everything that was asked. When the load changes, it no longer fits. */
  key: string;
  at: string;
  /** "Gemini 4 Hydrogen" */
  model: string;
  parts: Record<AiPartId, AiPart>;
  /** What to ask or tell the broker. */
  broker: string[];
}
