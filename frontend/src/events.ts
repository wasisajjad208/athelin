export const LAUNCH_EVENT_ID = 'evt_launch_2026';
export type AthlenEvent = {
  event_id: string; title: string; subtitle: string; description: string;
  city: string; venue: string; starts_at: string | null; price_pkr: number;
  attendees_count: number; going: boolean; announcement_target: number;
  threshold_reached: boolean; discount_percent: number; discount_limit: number;
  early_spots_left: number; my_discount_percent: number; my_ticket_price_pkr: number;
  rsvp_position: number | null;
};
export type EventGuest = {
  user_id: string; name: string; email: string; role: string; position: number;
  rsvped_at: string | null; discount_percent: number; ticket_price_pkr: number;
};
export type GuestPage = { event: AthlenEvent; guests: EventGuest[]; total: number; offset: number; limit: number };
export const pkr = (amount: number) => `PKR ${amount.toLocaleString('en-PK')}`;
export const eventDate = (value: string) => new Date(value).toLocaleString('en-PK', {
  timeZone: 'Asia/Karachi', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
});