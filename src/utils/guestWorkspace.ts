import type {
  ApsDeadline,
  ApsMember,
  ApsPayment,
  Assembly,
  CasaleEvent,
  CashEntry,
  CourseItem,
  EquipmentItem,
  ExternalContact,
  GasOrder,
  GasProduct,
  InventoryItem,
  Member,
  PollItem,
  ReimbursementItem,
  ShoppingItem,
  TaskItem,
  WikiPage,
} from '../types';

export const GUEST_UID = 'guest-ospite-local';
const GUEST_NAME_KEY = 'lsa100celle_guest_name_v1';
const GUEST_MODE_KEY = 'lsa100celle_guest_mode_v1';
const SESSION_UNLOCKED_KEY = 'lsa100celle_session_unlocked_v1';

export function loadGuestName(): string {
  try {
    return localStorage.getItem(GUEST_NAME_KEY) || 'Ospite';
  } catch {
    return 'Ospite';
  }
}

export function saveGuestName(name: string) {
  try {
    localStorage.setItem(GUEST_NAME_KEY, name.trim().slice(0, 60) || 'Ospite');
  } catch {
    // Ignore storage quota errors
  }
}

export function loadGuestModeFlag(): boolean {
  try {
    return sessionStorage.getItem(GUEST_MODE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveGuestModeFlag(active: boolean) {
  try {
    if (active) sessionStorage.setItem(GUEST_MODE_KEY, '1');
    else sessionStorage.removeItem(GUEST_MODE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function loadSessionUnlocked(): boolean {
  try {
    return sessionStorage.getItem(SESSION_UNLOCKED_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveSessionUnlocked(unlocked: boolean) {
  try {
    if (unlocked) sessionStorage.setItem(SESSION_UNLOCKED_KEY, '1');
    else sessionStorage.removeItem(SESSION_UNLOCKED_KEY);
  } catch {
    // Ignore storage errors
  }
}

export interface GuestWorkspaceBundle {
  members: Member[];
  contacts: ExternalContact[];
  assemblies: Assembly[];
  tasks: TaskItem[];
  polls: PollItem[];
  events: CasaleEvent[];
  inventory: InventoryItem[];
  equipment: EquipmentItem[];
  cashEntries: CashEntry[];
  reimbursements: ReimbursementItem[];
  shoppingItems: ShoppingItem[];
  gasCatalog: GasProduct[];
  gasOrders: GasOrder[];
  courses: CourseItem[];
  wikiPages: WikiPage[];
  apsMembers: ApsMember[];
  apsPayments: ApsPayment[];
  apsDeadlines: ApsDeadline[];
}

// Always starts completely empty (zero pre-inserted demo data)
export function getEmptyWorkspaceData(): GuestWorkspaceBundle {
  return {
    members: [],
    contacts: [],
    assemblies: [],
    tasks: [],
    polls: [],
    events: [],
    inventory: [],
    equipment: [],
    cashEntries: [],
    reimbursements: [],
    shoppingItems: [],
    gasCatalog: [],
    gasOrders: [],
    courses: [],
    wikiPages: [],
    apsMembers: [],
    apsPayments: [],
    apsDeadlines: [],
  };
}
