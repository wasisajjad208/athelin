export type PackageOffer = { offer_id: string; trainer_id: string; sessions: 4 | 6 | 12; session_type: 'online' | 'in_person'; price_pkr: number; enabled: boolean };
export type PackageSession = { booking_id: string; scheduled_at: string; status: string; rate: number; package_session_index: number };
export type PackageBooking = {
  package_booking_id: string; offer_id: string; trainer_id: string; client_id: string;
  trainer_name: string; client_name: string; session_type: 'online' | 'in_person'; session_count: number;
  total_price_pkr: number; status: string; paid: boolean; completed_count: number; finished_count: number;
  training_venue?: { name: string; address: string; city: string } | null; notes: string; created_at: string; sessions: PackageSession[];
};
export const packageDate = (date: string) => new Date(date).toLocaleString('en-PK', { timeZone: 'Asia/Karachi', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const packageStatus = (status: string) => ({ pending: 'Awaiting trainer', accepted: 'Awaiting payment', ongoing: 'Ongoing', completed: 'Completed', rejected: 'Declined', cancelled: 'Cancelled' }[status] ?? status);