/**
 * Shared shapes mirroring server Prisma models (server/prisma/schema.prisma).
 * Grown as each screen needs a new one -- not a full client-side schema mirror.
 */

export type EmployeeRole = 'MANAGER' | 'WORKER' | 'INTERN';

export type Profile = {
  id: string;
  name: string;
  mobile: string;
  email?: string | null;
  is_active: boolean;
  address?: string | null;
  avatar?: { image_url: string } | null;
};

export type MaritalStatus = 'SINGLE' | 'MARRIED' | 'DIVORCED' | 'WIDOWED';
export type EmploymentStatus = 'APPOINTED' | 'PROBATION' | 'CONFIRMED' | 'TERMINATED';

export type Employee = {
  id: string;
  profile_id: string;
  role: EmployeeRole;
  salary: string; // Decimal -> JSON string
  joining_date: string;
  rating: number | null;
  profile: Profile;
  // Hire profile (GET /employees/:id). Optional: older rows predate it.
  date_of_birth?: string | null;
  marital_status?: MaritalStatus | null;
  education?: string | null;
  experience?: string | null;
  experience_years?: number | null;
  nid_number?: string | null;
  emergency_name?: string | null;
  emergency_relation?: string | null;
  emergency_phone?: string | null;
  employment_status?: EmploymentStatus;
  probation_end_date?: string | null;
};

export type House = {
  id: string;
  name: string;
  type: 'BROODER' | 'GROWER' | 'LAYER';
  number: number;
  capacity: number | null;
  is_active: boolean;
};

export type Batch = {
  id: string;
  batch_code: string;
  breed: string;
  status: 'RUNNING' | 'CLOSED' | 'SOLD';
  starting_date: string;
  expected_selling_date: string;
  initial_chick_count: number;
};

export type BatchHouseBalance = {
  id: string;
  batch_id: string;
  house_id: string;
  quantity: number;
  updated_at: string;
  batch?: Batch;
  house?: House;
};

export type Item = {
  id: string;
  name: string;
  category: string;
  unit: string;
  is_unit_tracked: boolean;
  is_active: boolean;
  /** Decimal as a string; null/absent = no reorder level set. */
  reorder_level?: string | null;
  /** Conversions to Item.unit; GET /items includes them. */
  itemUnits?: ItemUnit[];
};

export type ItemUnit = {
  unit: string;
  /** Decimal string: 1 of `unit` = this many of Item.unit. */
  factor_to_base: string;
  is_usable: boolean;
  /** The unit's current name; absent from servers before 2026-11-24 and on old cached data. */
  unitRef?: { label: string };
};

export type TaskType = {
  id: string;
  code: string;
  label: string;
  is_active: boolean;
};

export type Task = {
  id: string;
  code: string;
  label: string;
  task_type_id: string | null;
  task_type: TaskType | null;
  is_active: boolean;
};

export type ScoreEntry = {
  id: string;
  employee_id: string;
  given_by_id: string;
  criterion: string;
  points: number;
  reason: string;
  /** The day it happened (the server's `incident_date`). */
  incident_date: string;
  status?: 'ACTIVE' | 'DISPUTED' | 'VOIDED';
  /** Included by the server so the history can name who gave the entry --
   *  given_by_id is any Profile, so this can be an Admin, not just an
   *  Employee. */
  given_by?: { id: string; name: string; role: string };
};

/** A month's locked payroll. Money arrives as decimal strings. Pay is the fixed wage plus an allowance that
 *  moves with the month's points: total_pay = fixed_wage + allowance. */
export type PayrollRecord = {
  id: string;
  employee_id: string;
  /** The first of the month, midnight UTC. */
  month: string;
  reference_salary: string;
  fixed_wage: string;
  /** Raw sum of the month's points, before the clamp. */
  score_sum: number;
  /** The clamped adjustment, a whole percent. */
  adjustment_percent: number | string;
  allowance: string;
  total_pay: string;
};

export type Warehouse = {
  id: string;
  name: string;
};

/** GET /items/stock-by-location -- the computed running balance per
 *  (item, location). `balance` is a Decimal serialized as a string. */
export type StockByLocation = {
  item_id: string;
  location_type: 'WAREHOUSE' | 'HOUSE';
  location_id: string;
  location_name: string;
  balance: string;
};

export type Purchase = {
  id: string;
  supplier_id: string;
  purchase_date: string;
};

export type PurchaseItem = {
  id: string;
  purchase_id: string;
  item_id: string;
  /** The unit this line was bought in (e.g. BOTTLE). A coded StockUnit is one of these. */
  unit: string;
  base_quantity: string;
  /** Bottles this lot splits into; null until the first link fixes it. Caps StockUnits server-side. */
  unit_count: number | null;
  _count?: { stockUnits: number };
  /** When a code was last linked to this line; null if none ever was. */
  last_linked_at: string | null;
  /** Units linked since the `since` the list was asked for (start of today). */
  linked_since: number;
  item: Item;
  purchase: Purchase;
};

export type StockUnitStatus = 'UNASSIGNED' | 'PRINTED' | 'BOUND' | 'IN_USE' | 'CONSUMED' | 'DISPOSED' | 'SOLD';

/** GET /sale-scans rows: a QR sale waiting for its bottles. No money -- managers never see it. */
export type ScanSale = {
  id: string;
  sale_date: string;
  customer_name: string | null;
  lines: { id: string; item_name: string; quantity: number; scanned: number }[];
};

/** GET /sale-scans/:id: the sale plus the bottles already scanned out on it. size is in the item's unit. */
export type ScanSaleDetail = ScanSale & {
  bottles: { id: string; line_id: string; size: string; unit: string; lot_date: string; sold_by: string | null; sold_at: string }[];
};

/** POST /sale-scans/:id/scan */
export type ScanResult = { line_id: string; item_name: string; scanned: number; quantity: number; sale_done: boolean };

export type StockUnit = {
  id: string;
  purchase_item_id: string | null;
  status: StockUnitStatus;
  bound_at: string | null;
  bound_by_id: string | null;
  /** Present on GET /stock-units/:id and the list (server withRelations). */
  purchase_item?: { id: string; item_id: string; unit: string; item: Item } | null;
  /** Newest first, at most one: the latest allocation is the unit's current location. */
  houseAllocations?: {
    house_id: string | null;
    /** When it arrived where it is now. */
    occurred_at?: string;
    house?: { id: string; name: string } | null;
  }[];
};

export type Doctor = {
  id: string;
  profile_id: string;
  specialty: string | null;
  profile: Profile;
};

export type TaskAssignmentStatus = 'PENDING' | 'DONE' | 'CANCELLED';

export type TaskAssignment = {
  id: string;
  employee_id: string;
  assigned_by_id: string;
  task_id: string;
  title: string;
  description: string | null;
  house_id: string | null;
  location_note: string | null;
  due_at: string;
  status: TaskAssignmentStatus;
  completed_at: string | null;
  completion_note: string | null;
  task: Task;
  employee: Employee;
  house: House | null;
};

export type AlertLevel = 'INFO' | 'WARNING' | 'CRITICAL';

/** GET /alerts rows. Named FarmAlert so it never collides with React Native's `Alert`. */
export type FarmAlert = {
  id: string;
  title: string;
  description: string | null;
  type: 'EMPLOYEE' | 'BATCH' | 'FEED' | 'MEDICINE' | 'SYSTEM';
  level: AlertLevel;
  status: 'ACTIVE' | 'RESOLVED';
  issued_at: string;
  resolved_at: string | null;
  created_at: string;
  /** What the alert is about: an item, house, task or person id, depending on the family in `dedupe_key`. */
  related_id: string | null;
  /** "FAMILY:id" naming the condition. Null for an alert a person raised by hand. */
  dedupe_key: string | null;
};

export type NotificationKind =
  | 'TASK_ASSIGNED'
  | 'POINTS_GIVEN'
  | 'POINTS_VOIDED'
  | 'PAYSLIP_READY'
  | 'PAYOUT_CONFIRMED'
  | 'PAYOUT_FAILED'
  | 'BONUS_GRANTED'
  | 'PASSWORD_CHANGED'
  | 'PASSWORD_RESET';

/** GET /notifications rows: something that happened to the signed-in person. Named so it never collides with
 *  the browser's `Notification`. */
export type AppNotification = {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string | null;
  /** The task, score entry, payroll record, payout or bonus it is about. */
  related_id: string | null;
  read_at: string | null;
  created_at: string;
};

/** One coded unit moved into a house — GET /stock-house-allocations?house_id=. */
export type HouseAllocation = {
  id: string;
  type: 'ALLOCATION' | 'REALLOCATION' | 'RETURN';
  occurred_at: string;
  stock_unit: { id: string; purchase_item?: { item: Item } | null };
};

/** One draw of stock in a house — GET /consumptions?house_id=. */
export type HouseConsumption = {
  id: string;
  item: Item;
  /** Decimal as a string. */
  quantity: string;
  unit: string;
  date: string;
  /** Given to the owner's home animals, not a batch. Absent from older servers. */
  for_home?: boolean;
  recorded_by?: { id: string; name: string } | null;
};

/** GET /stock-house-allocations/summary and /consumptions/summary. */
export type StockActivitySummary = {
  total: number;
  today: number;
  week: number;
  items: number;
  last_at: string | null;
};

/** One item's coded units sitting in a house, unused — GET /houses/:id/coded-stock. */
export type HouseCodedStock = {
  item_id: string;
  item_name: string;
  /** The item's own unit, which `quantity` is in. */
  unit: string;
  /** What one coded unit is (BOTTLE) when they are all the same; null when mixed. */
  pack_unit: string | null;
  /** pack_unit's current name; absent from older servers. */
  pack_label?: string | null;
  units: number;
  /** Of `units`, how many are already opened (IN_USE) -- only asked for by "Use an item -> Consumed". */
  in_use?: number;
  /** Null when a lot's bottle count isn't set, so its size is unknown. */
  quantity: number | null;
};


// ── Counter sale (GET/POST /counter/*, manager level). Money is a decimal string on the wire. ──

export type CounterLastPrice = { unit_price: string; unit: string | null } | null;

/** GET /counter/units/:id -- what a scanned bottle is, how big, what it cost, what the item last sold at. */
export type CounterUnit = {
  id: string;
  status: StockUnitStatus;
  item_id: string;
  item_name: string;
  /** The item's base unit, which `size` is in. */
  unit: string;
  size: string;
  /** What this bottle cost (landed). */
  cost: string;
  last_price: CounterLastPrice;
};

/** GET /counter/stock-items?warehouse_id= -- bought-stock items with a balance there. */
export type CounterStockItem = {
  item_id: string;
  name: string;
  base_unit: string;
  /** In the base unit. */
  available: string;
  /** Units it can be sold in; the base unit first, factor "1". */
  units: { unit: string; factor_to_base: string }[];
  /** Landed average cost per base unit; null when never bought. */
  cost_per_base: string | null;
  last_price: CounterLastPrice;
};

export type CounterCustomer = { id: string; name: string; mobile: string; company: string | null; owed: string };
export type CounterAccount = { id: string; label: string; type: string };

export type CounterDiscount = { type: 'FLAT' | 'PERCENT'; value: number };

/** POST /counter/sales body. */
export type CounterSavePayload = {
  client_key: string;
  /** YYYY-MM-DD, the farm day. */
  sale_date: string;
  customer_id?: string;
  warehouse_id?: string;
  /** unit_price left out = price later. */
  qr_lines: { item_id: string; unit_price?: number; discount?: CounterDiscount; stock_unit_ids: string[] }[];
  stock_lines: { item_id: string; unit: string; quantity: number; unit_price?: number; discount?: CounterDiscount }[];
  discount?: CounterDiscount;
  paid_amount: number;
  paid_to_instrument_id?: string;
  note?: string;
};

export type CounterSaleResult = {
  sales: { id: string; kind: 'CODED' | 'STOCK'; total: string; paid: string; due: string }[];
  subtotal: string;
  discount: string;
  total: string;
  paid: string;
  due: string;
  bottles: number;
};

/** GET /counter/sales rows. */
export type CounterSaleRow = {
  id: string;
  kind: 'CODED' | 'STOCK';
  sale_date: string;
  customer_name: string | null;
  total: string;
  paid: string;
  due: string;
  status: 'ACTIVE' | 'CANCELLED';
  /** A QR sale with packs still to scan out. */
  waiting_scan: boolean;
  /** Saved with lines still to price: total is the priced lines only (older servers leave it out). */
  price_pending?: boolean;
};

/** GET /counter/sales/:id -- read-only, never carries cost. */
export type CounterSaleDetail = CounterSaleRow & {
  discount_type: 'FLAT' | 'PERCENT' | null;
  discount_value: string | null;
  lines: {
    id: string;
    price_pending: boolean;
    item_name: string;
    quantity: string;
    unit: string | null;
    unit_price: string;
    discount_type: 'FLAT' | 'PERCENT' | null;
    discount_value: string | null;
    total_price: string;
    scanned: number;
  }[];
  payments: { date: string; amount: string; account: string | null }[];
};
