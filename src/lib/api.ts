import { httpsCallable } from "firebase/functions";
import { functions } from "./firebase";
import type { FinRules, Handoff } from "../features/finance/financeData";
import { Role } from "../types/roles";

export const createUserFn = httpsCallable<{ email: string; displayName: string; role: Role; studentId?: string }, { uid: string; setPasswordLink: string }>(functions, "createUser");
export const setUserActiveFn = httpsCallable<{ uid: string; active: boolean; reason?: string }, { ok: boolean }>(functions, "setUserActive");
export const setUserRoleFn = httpsCallable<{ uid: string; role: Role; reason: string }, { ok: boolean }>(functions, "setUserRole");
export const passwordLinkFn = httpsCallable<{ uid: string }, { setPasswordLink: string }>(functions, "createPasswordLink");
export const errText = (e: any) => e?.message?.replace(/^.*?:\s*/, "") || "Ocurrió un error. Inténtalo de nuevo.";
export const linkGuardianFn = httpsCallable<{ studentId: string; guardianUid: string }, { ok: boolean }>(functions, "linkGuardian");
export const sendAnnouncementFn = httpsCallable<{ title: string; content: string; target: string; groupId?: string }, { id: string; recipients: number }>(functions, "sendAnnouncement");
export interface PaymentIn { requestId: string; studentId: string; date: string; periodLabel: string; concept: string; amountCents: number; classesS: number; classesF: number; method: string; payerName: string; transferRef?: string; notes?: string; confirmDuplicate?: boolean }
export interface ExpenseIn { requestId: string; studentId: string; date: string; concept: string; amountCents: number; ticketNumber?: string; notes?: string; receiptPath?: string; confirmDuplicate?: boolean }
export const recordPaymentFn = httpsCallable<PaymentIn, { id: string; folio: string; repeated: boolean }>(functions, "recordPayment");
export const recordExpenseFn = httpsCallable<ExpenseIn, { id: string; repeated: boolean }>(functions, "recordStudentExpense");
export const cancelRecordFn = httpsCallable<{ kind: "payment" | "expense"; studentId: string; id: string; reason: string }, { ok: boolean }>(functions, "cancelRecord");
// Si el servidor detecta un posible duplicado, devuelve details.duplicate: se pide confirmar y se reenvía con confirmDuplicate.
export const isDup = (e: any) => e?.code === "functions/already-exists" && e?.details?.duplicate === true;
export const getRulesFn = httpsCallable<Record<string, never>, { rules: FinRules; isDefault: boolean; updatedAt: number | null; reason: string | null }>(functions, "getFinancialRules");
export const saveRulesFn = httpsCallable<Pick<FinRules, "classPriceCents" | "items"> & { reason: string }, { version: number }>(functions, "saveFinancialRules");
export const createHandoffFn = httpsCallable<{ date: string; note?: string; payments: { studentId: string; id: string }[] }, { id: string; folio: string; totalCents: number }>(functions, "createHandoff");
export const confirmHandoffFn = httpsCallable<{ handoffId: string; receivedCashCents: number; receivedTransferCents: number; note?: string }, { status: Handoff["status"]; differenceCents: number }>(functions, "confirmHandoff");
export const cancelHandoffFn = httpsCallable<{ handoffId: string; reason: string }, { ok: boolean }>(functions, "cancelHandoff");
export interface TPreview { weekdayClasses: number; weekendClasses: number; weekdayCents: number; weekendCents: number; calculatedCents: number; count: number; rate: { S: number; F: number }; existing: { folio: string; status: string }[] }
export const previewTeacherPayFn = httpsCallable<{ teacherId: string; start: string; end: string }, TPreview>(functions, "previewTeacherPayment");
export const createTeacherPayFn = httpsCallable<{ teacherId: string; start: string; end: string; adjustmentCents: number; adjustmentReason?: string; duplicateReason?: string }, { id: string; folio: string; totalCents: number }>(functions, "createTeacherPayment");
export const authorizeTeacherPayFn = httpsCallable<{ id: string }, { ok: boolean }>(functions, "authorizeTeacherPayment");
export const payTeacherPayFn = httpsCallable<{ id: string; method: string; date: string; transferRef?: string; ackName: string; note?: string }, { ok: boolean }>(functions, "payTeacherPayment");
export const cancelTeacherPayFn = httpsCallable<{ id: string; reason: string }, { ok: boolean }>(functions, "cancelTeacherPayment");
export interface OpExpenseIn { requestId: string; date: string; concept: string; category: string; amountCents: number; method: string; beneficiary: string; notes?: string; receiptPath?: string; studentExpense?: { studentId: string; id: string }; confirmDuplicate?: boolean }
export const recordOperatingFn = httpsCallable<OpExpenseIn, { id: string; repeated: boolean }>(functions, "recordOperatingExpense");
export const cancelOperatingFn = httpsCallable<{ id: string; reason: string }, { ok: boolean }>(functions, "cancelOperatingExpense");
export interface DistPart { classes: number; ruleCents: number; calculatedCents: number }
export interface DistLine { key: string; label: string; beneficiary: string; S: DistPart; F: DistPart; calculatedCents: number; deliveredCents: number; status: string }
export interface DistPreview { base: { S: { classes: number; receivedCents: number }; F: { classes: number; receivedCents: number } }; lines: DistLine[]; receivedCents: number; allocatedCents: number; unallocatedCents: number; count: number; versions: number[] }
export const buildDistributionFn = httpsCallable<{ start: string; end: string; commit?: boolean }, DistPreview & { id?: string; folio?: string }>(functions, "buildDistribution");
export const deliverLineFn = httpsCallable<{ id: string; key: string; amountCents: number; method: string; date: string; receiverName: string }, { ok: boolean }>(functions, "deliverDistributionLine");
export const cancelDistributionFn = httpsCallable<{ id: string; reason: string }, { ok: boolean }>(functions, "cancelDistribution");
export const movementFn = httpsCallable<{ requestId: string; kind: string; account: string; date: string; concept: string; reason?: string; amountCents: number; refClosingId?: string }, { id: string; repeated: boolean }>(functions, "createCashMovement");
export const saveClosingFn = httpsCallable<{ id?: string; type: string; start: string; end: string; initialCashCents: number; initialBankCents: number; notes?: string }, { id: string; folio: string }>(functions, "saveClosing");
export const closingStatusFn = httpsCallable<{ id: string; status: string; note?: string }, { ok: boolean }>(functions, "setClosingStatus");
export const saveSettingsFn = httpsCallable<{ doc: "main" | "site"; data: Record<string, unknown> }, { changed: number }>(functions, "saveAcademySettings");
export const requestCancelFn = httpsCallable<{ studentId: string; lessonId: string; reason: string; choice: "reponer" | "cancelar"; makeupDate?: string; makeupTime?: string }, { ok: boolean }>(functions, "requestClassCancellation");
export const completeMakeupFn = httpsCallable<{ lessonId: string; markHeld?: boolean }, { restored: boolean }>(functions, "completeMakeup");
export const decideRequestFn = httpsCallable<{ studentId: string; lessonId: string; accept: boolean; note?: string }, { ok: boolean }>(functions, "decideClassRequest");
export const bookBalanceFn = httpsCallable<{ studentId: string }, { budget: number; spent: number; used: number; balance: number }>(functions, "getBookBalance");
export const requestBookFn = httpsCallable<{ requestId: string; bookId: string; studentId: string; useCredit: boolean; payMethod: "bbva" | "paypal" }, { id: string; folio: string; creditUsedCents: number; payCents: number }>(functions, "requestBookOrder");
export const confirmBookPayFn = httpsCallable<{ orderId: string; reference: string }, { ok: boolean }>(functions, "confirmBookPayment");
export const deliverBookFn = httpsCallable<{ orderId: string }, { ok: boolean }>(functions, "deliverBookOrder");
export const cancelBookFn = httpsCallable<{ orderId: string }, { ok: boolean }>(functions, "cancelBookOrder");
export const openingClassesFn = httpsCallable<{ items: { studentId: string; classes: number }[] }, { changed: number }>(functions, "setOpeningClasses");
