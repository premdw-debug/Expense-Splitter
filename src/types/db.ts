// Row types mirroring 001_initial_schema.sql. Money is whole paise.
// uuid, date and timestamptz all arrive as strings.
export interface Profile { id: string; name: string; upi_id: string | null; created_at: string }
export interface Group { id: string; name: string; invite_code: string; invite_expires_at: string | null; created_by: string; created_at: string }
export interface Member {
  id: string; group_id: string; user_id: string | null; pending_user_id: string | null
  display_name: string; created_at: string
}
export interface Expense {
  id: string; group_id: string; paid_by: string /* members.id */; amount_paise: number
  title: string; category: string; split_type: 'equal' | 'exact' | 'percent' | 'shares'
  spent_on: string; created_by: string; deleted_at: string | null; request_key: string
  created_at: string; updated_at: string
}
export interface Split { expense_id: string; member_id: string; share_paise: number; input_value: number | null }
export interface Settlement {
  id: string; group_id: string; from_member: string; to_member: string; amount_paise: number
  status: 'pending' | 'confirmed' | 'rejected'; created_by: string; created_at: string
  confirmed_at: string | null; confirmed_by: string | null; request_key: string
}
export interface Activity {
  id: string; group_id: string; actor: string; action: string
  details: Record<string, unknown>; created_at: string
}
// Shape returned by the get_group_by_invite_code RPC
export interface InvitePreview {
  group_id: string; name: string
  unclaimed_members: { id: string; display_name: string; has_pending_claim: boolean }[]
}
