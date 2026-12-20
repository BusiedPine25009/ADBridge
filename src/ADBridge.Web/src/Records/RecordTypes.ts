// Типы данных площадок и заявок, возвращаемых API.
export type BaseRecord = { id: string; title: string; photoIds: string[]; isArchived: boolean; moderationReason?: string | null }
export type Placement = BaseRecord & { description: string | null; city: string | null; country: string | null; address: string | null; format: string | null; priceKzt: number | null; isPublished: boolean; wasPublished: boolean; isMine: boolean; ownerId: string }
export type AdRequest = BaseRecord & {
  description: string | null; city: string | null; country: string | null; format: string | null
  budgetKzt: number | null; startDate: string | null; endDate: string | null; isCancelled: boolean; audience: string | null
}
export type RecordKind = 'placement' | 'request'
export type Formats = Record<string, string>
export type Catalog = { items: Placement[]; cities: string[] }
