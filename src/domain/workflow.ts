import { z } from 'zod';
import { operatorDate } from './validation.ts';
import type { Booking, PlanView, Slot } from './model.ts';

const plain = (max: number, min = 0) => z.string().trim().min(min).max(max).refine((value) => !/[<>\u0000-\u001f\u007f]/.test(value));
const minute = z.number().int().min(0).max(1440).multipleOf(15);
export const noteSchema = plain(160);
export const intakeRequest = z.object({
  date: operatorDate, grower: plain(60, 2), name: plain(42, 2), crop: plain(30, 2),
  minutes: minute.min(15).max(240), deadline: minute.min(15),
  phone: z.string().trim().regex(/^(?:|[6-9]\d{9}|\+[1-9]\d{7,14})$/).transform((value) => /^\d{10}$/.test(value) ? `+91${value}` : value),
  note: noteSchema, language: z.enum(['hi', 'en']), website: z.string().max(80).optional(),
});
export const growerAction = z.discriminatedUnion('action', [
  z.object({ action: z.literal('ACKNOWLEDGE') }),
  z.object({ action: z.literal('REQUEST_DEFER'), note: noteSchema }),
  z.object({ action: z.literal('REQUEST_HELP'), note: noteSchema }),
  z.object({ action: z.literal('REQUEST_SWAP'), start: minute, end: minute, note: noteSchema }).refine(({ start, end }) => start < end),
  z.object({ action: z.literal('WITHDRAW') }),
]);
export const operatorDecision = z.object({
  action: z.enum(['preview', 'approve', 'decline']), id: z.string().uuid(), note: noteSchema.optional(), directory: z.boolean().optional(),
  swap: z.string().min(1).max(36).optional(), todayVersion: z.number().int().nonnegative().optional(), tomorrowVersion: z.number().int().nonnegative().optional(),
});
export type IntakeRequest = Omit<z.output<typeof intakeRequest>, 'website'>;
export type GrowerAction = Exclude<z.output<typeof growerAction>['action'], 'WITHDRAW'>;
export type RequestKind = 'TURN_REQUEST' | GrowerAction;
export type RequestStatus = 'PENDING' | 'APPROVED' | 'DECLINED' | 'WITHDRAWN';
export type IntakeDetails = { pump: string; hours: Slot; outage: boolean };
export type RequestView = { requestRef: string; status: RequestStatus; kind: RequestKind; date: string; submittedAtIst: string; note?: string; updatedAt?: string; ticket?: string; movedTo?: string };
export type InboxEntry = RequestView & { id: string; plotId?: string; details?: IntakeRequest; message?: string; preferred?: Slot };
export type InboxPreview = { before: PlanView | null; after: PlanView; tomorrow?: PlanView; candidates?: Array<{ id: string; name: string; slot: Booking }>; todayVersion: number; tomorrowVersion?: number };
