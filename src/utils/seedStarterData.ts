import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { WORKSPACE_ID } from '../types';

function offsetDate(daysFromToday: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  return d.toISOString().slice(0, 10);
}

/**
 * Seeds a focused starter dataset (strictly <= 10 docs) on explicit user click
 * so volunteers can test every LSA 100celle module immediately.
 */
export async function seedStarterWorkspace(uid: string, displayName: string): Promise<void> {
  const batch = writeBatch(db);
  const ts = serverTimestamp();

  // 1. Active Assembly (OdG + Active Minutes with @Nome commitments)
  batch.set(doc(db, 'assemblies', 'seed-assemblea-1'), {
    title: 'Assemblea di Gestione — Programmazione Mese & Mercato',
    date: offsetDate(0),
    circle: 'assemblea',
    status: 'in_corso',
    odgItems: [
      { id: 'odg-1', title: 'Verifica turni serata Biosteria venerdì', minutes: 15, proposer: displayName, done: true },
      { id: 'odg-2', title: 'Ordine birra artigianale e reso fusti vuoti', minutes: 10, proposer: 'Marco', done: false },
      { id: 'odg-3', title: 'Manutenzione banco ciclofficina e proiettore sala corsi', minutes: 20, proposer: 'Sara', done: false },
    ],
    blocks: [
      { id: 'blk-1', type: 'intestazione', content: 'Apertura e stato cassa Casale' },
      { id: 'blk-2', type: 'decisione', content: 'Approvata serata benefit di venerdì con apertura Taverna alle 19:30.' },
      { id: 'blk-3', type: 'impegno', content: '@Marco confermare reso 4 fusti vuoti al birrificio entro giovedì' },
      { id: 'blk-4', type: 'impegno', content: '@Sara verificare cavo HDMI proiettore Sala Corsi prima di sabato' },
    ],
    workspaceId: WORKSPACE_ID,
    createdBy: uid,
    createdAt: ts,
    updatedAt: ts,
  });

  // 2. Event 1 (Upcoming within 48h with uncovered shifts -> triggers real 48h alert)
  batch.set(doc(db, 'events', 'seed-evento-biosteria'), {
    title: 'Serata Biosteria & Musica Acustica',
    spaceId: 'taverna',
    circle: 'taverna',
    date: offsetDate(1),
    startTime: '19:30',
    endTime: '23:30',
    recurrence: 'settimanale',
    status: 'pubblico',
    promoTextReady: true,
    promoGraphicReady: true,
    promoPublished: false,
    shifts: [
      { id: 'sh-1', role: 'Bar / Spina', startTime: '19:30', endTime: '23:30', volunteerUid: uid, volunteerName: displayName },
      { id: 'sh-2', role: 'Cucina', startTime: '18:30', endTime: '22:30', volunteerUid: '', volunteerName: '' },
      { id: 'sh-3', role: 'Cassa & Chiusura', startTime: '20:00', endTime: '23:45', volunteerUid: '', volunteerName: '' },
    ],
    notes: 'Menu stagionale con verdure dell’orto e produttori del GAS.',
    workspaceId: WORKSPACE_ID,
    createdBy: uid,
    createdAt: ts,
    updatedAt: ts,
  });

  // 3. Event 2 (Mercato Contadino)
  batch.set(doc(db, 'events', 'seed-evento-mercato'), {
    title: 'Mercato Contadino & Consegna GAS',
    spaceId: 'cortile_mercato',
    circle: 'mercato_gas',
    date: offsetDate(3),
    startTime: '09:00',
    endTime: '14:00',
    recurrence: 'settimanale',
    status: 'confermato_interno',
    promoTextReady: true,
    promoGraphicReady: false,
    promoPublished: false,
    shifts: [
      { id: 'sh-m1', role: 'Apertura & Gazebo', startTime: '08:15', endTime: '10:30', volunteerUid: '', volunteerName: '' },
      { id: 'sh-m2', role: 'Smistamento GAS', startTime: '10:30', endTime: '13:30', volunteerUid: uid, volunteerName: displayName },
    ],
    notes: 'Preparare 4 gazebo e bilancia al centro del cortile.',
    workspaceId: WORKSPACE_ID,
    createdBy: uid,
    createdAt: ts,
    updatedAt: ts,
  });

  // 4. Inventory Item 1 (Beer with pack conversion & returnable kegs, below threshold!)
  batch.set(doc(db, 'inventoryItems', 'seed-inv-birra'), {
    name: 'Birra Artigianale IPA 33cl',
    category: 'birra_vino',
    location: 'Frigo Bar 1',
    quantity: 14,
    dischargeUnit: 'bottiglie',
    purchaseUnit: 'casse',
    unitsPerPack: 24,
    minThreshold: 24,
    expiryDate: offsetDate(45),
    emptyReturnables: 3,
    supplier: 'Birrificio Cooperativo Lazio',
    qrCode: 'LSA-BAR-IPA33',
    workspaceId: WORKSPACE_ID,
    createdBy: uid,
    createdAt: ts,
    updatedAt: ts,
  });

  // 5. Inventory Item 2 (Fresh kitchen item expiring within 7 days -> FIFO alert!)
  batch.set(doc(db, 'inventoryItems', 'seed-inv-mozzarella'), {
    name: 'Formaggi Freschi Biosteria',
    category: 'cucina_fresco',
    location: 'Frigo Cucina',
    quantity: 8,
    dischargeUnit: 'porzioni',
    purchaseUnit: 'cassette',
    unitsPerPack: 10,
    minThreshold: 6,
    expiryDate: offsetDate(4),
    emptyReturnables: 1,
    supplier: 'Caseificio Agro Romano',
    qrCode: 'LSA-CUC-FORM01',
    workspaceId: WORKSPACE_ID,
    createdBy: uid,
    createdAt: ts,
    updatedAt: ts,
  });

  // 6. Equipment Item (Ciclofficina / Audio)
  batch.set(doc(db, 'equipment', 'seed-eq-audio'), {
    name: 'Mixer Audio 8 Canali + 2 Casse Attive',
    category: 'audio_video',
    status: 'disponibile',
    borrowerName: '',
    expectedReturnDate: '',
    faultNote: '',
    location: 'Armadio Tecnico Taverna',
    qrCode: 'LSA-EQ-AUDIO01',
    workspaceId: WORKSPACE_ID,
    createdBy: uid,
    createdAt: ts,
    updatedAt: ts,
  });

  // 7. Cash Entry (Prima Nota)
  batch.set(doc(db, 'cashEntries', 'seed-cash-1'), {
    fund: 'taverna',
    entryType: 'chiusura_serata',
    amount: 428.5,
    electronicAmount: 112.0,
    floatAmount: 150.0,
    description: 'Chiusura serata Taverna — cena sociale e bar',
    date: offsetDate(-2),
    reimbursedFromId: '',
    createdByName: displayName,
    workspaceId: WORKSPACE_ID,
    createdBy: uid,
    createdAt: ts,
    updatedAt: ts,
  });

  // 8. GAS Catalog Product
  batch.set(doc(db, 'gasCatalog', 'seed-gas-olio'), {
    producer: 'Azienda Agricola Sabina Bio',
    productName: 'Olio EVO Biologico (Lattina 5L)',
    unit: 'lattina 5L',
    price: 54.0,
    available: true,
    deliveryDate: offsetDate(3),
    windowOpen: true,
    workspaceId: WORKSPACE_ID,
    createdBy: uid,
    createdAt: ts,
    updatedAt: ts,
  });

  // 9. Wiki Manual 1 (Apertura/Chiusura Casale)
  batch.set(doc(db, 'wikiPages', 'seed-wiki-apertura'), {
    title: 'Come si apre e chiude il Casale (Allarme e Contatori)',
    category: 'manuale_casale',
    circle: 'manutenzione',
    content:
      '1. Cancello carrabile: usare la chiave verde del mazzo principale.\n2. Quadro elettrico generale (ingresso Taverna): alzare interruttore Luci Cortile e Frighi Cucina.\n3. Valvola gas cucina: aprire la leva gialla dietro il banco prima di accendere i fuochi.\n4. Chiusura serale: verificare chiusura valvola gas, spegnere compressore Ciclofficina, chiudere i lucchetti del capanno Orto e inserire allarme perimetrale.',
    version: 2,
    fileName: 'procedura_apertura_casale_v2.md',
    fileType: 'Guida Operativa',
    fileUrl: '',
    updatedByName: displayName,
    workspaceId: WORKSPACE_ID,
    createdBy: uid,
    createdAt: ts,
    updatedAt: ts,
  });

  // 10. Wiki Manual 2 (Impianto Audio & Spina Birra)
  batch.set(doc(db, 'wikiPages', 'seed-wiki-spina'), {
    title: 'Impianto Audio e Attacco Fusti Spina Birra',
    category: 'manuale_casale',
    circle: 'taverna',
    content:
      'SPINA BIRRA:\n- Verificare pressione bombola CO2 a 2.2 bar prima di cambiare fusto.\n- Agganciare lo spinotto a baionetta e abbassare la leva fino allo scatto.\n- A fine serata chiudere sempre la valvola principale della bombola CO2 e sciacquare i becchi.\n\nIMPIANTO AUDIO:\n- Accendere prima il mixer (canali a zero), poi le casse attive.\n- Allo spegnimento seguire l’ordine inverso: prima casse, poi mixer.',
    version: 1,
    fileName: 'guida_spina_audio_v1.md',
    fileType: 'Guida Operativa',
    fileUrl: '',
    updatedByName: displayName,
    workspaceId: WORKSPACE_ID,
    createdBy: uid,
    createdAt: ts,
    updatedAt: ts,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'batch-seed-starter');
  }
}
