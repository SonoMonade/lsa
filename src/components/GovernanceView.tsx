import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  Download,
  Lock,
  Pencil,
  Plus,
  Send,
  Trash2,
  Unlock,
  Vote,
  X,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type {
  Assembly,
  CircleId,
  ExternalContact,
  Member,
  MemberPrivate,
  MinuteBlock,
  OdgItem,
  PollItem,
  PollVote,
  TaskItem,
} from '../types';
import { CIRCLES, getCircleLabel, makeSafeId, WORKSPACE_ID } from '../types';

interface Props {
  userUid: string;
  userName: string;
  userEmail: string;
  isAdmin: boolean;
  activeCircle: CircleId | 'all';
  assemblies: Assembly[];
  tasks: TaskItem[];
  polls: PollItem[];
  members: Member[];
  contacts: ExternalContact[];
  onNotify: (msg: string) => void;
}

type GovTab = 'assemblies' | 'tasks' | 'polls' | 'people';

export const GovernanceView: React.FC<Props> = ({
  userUid,
  userName,
  userEmail,
  isAdmin,
  activeCircle,
  assemblies,
  tasks,
  polls,
  members,
  contacts,
  onNotify,
}) => {
  const [tab, setTab] = useState<GovTab>('assemblies');
  const [selectedAssemblyId, setSelectedAssemblyId] = useState<string>('');

  // New assembly form
  const [showNewAsm, setShowNewAsm] = useState(false);
  const [asmTitle, setAsmTitle] = useState('');
  const [asmDate, setAsmDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [asmCircle, setAsmCircle] = useState<CircleId>('assemblea');

  // Edit active assembly header
  const [editingAsmHeader, setEditingAsmHeader] = useState(false);
  const [editAsmTitle, setEditAsmTitle] = useState('');
  const [editAsmDate, setEditAsmDate] = useState('');
  const [editAsmCircle, setEditAsmCircle] = useState<CircleId>('assemblea');
  const [editAsmStatus, setEditAsmStatus] = useState<Assembly['status']>('in_corso');
  const [confirmDeleteAsmId, setConfirmDeleteAsmId] = useState<string | null>(null);

  // OdG inputs & inline editing
  const [newOdgTitle, setNewOdgTitle] = useState('');
  const [newOdgMins, setNewOdgMins] = useState('15');
  const [editingOdgId, setEditingOdgId] = useState<string | null>(null);
  const [editOdgTitle, setEditOdgTitle] = useState('');
  const [editOdgMins, setEditOdgMins] = useState('15');
  const [editOdgProposer, setEditOdgProposer] = useState('');

  // Minute blocks inputs & inline editing / insert-after
  const [newBlockType, setNewBlockType] = useState<MinuteBlock['type']>('testo');
  const [newBlockText, setNewBlockText] = useState('');
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [editBlockType, setEditBlockType] = useState<MinuteBlock['type']>('testo');
  const [editBlockText, setEditBlockText] = useState('');
  const [insertAfterBlockId, setInsertAfterBlockId] = useState<string | null>(null);
  const [insertBlockType, setInsertBlockType] = useState<MinuteBlock['type']>('testo');
  const [insertBlockText, setInsertBlockText] = useState('');

  // Task form & inline editing
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskCircle, setNewTaskCircle] = useState<CircleId>('assemblea');
  const [newTaskAssignee, setNewTaskAssignee] = useState('');
  const [newTaskDue, setNewTaskDue] = useState('');
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTaskTitle, setEditTaskTitle] = useState('');
  const [editTaskCircle, setEditTaskCircle] = useState<CircleId>('assemblea');
  const [editTaskAssignee, setEditTaskAssignee] = useState('');
  const [editTaskDue, setEditTaskDue] = useState('');
  const [editTaskStatus, setEditTaskStatus] = useState<TaskItem['status']>('da_fare');

  // Polls state & inline editing
  const [showNewPoll, setShowNewPoll] = useState(false);
  const [pollTitle, setPollTitle] = useState('');
  const [pollDesc, setPollDesc] = useState('');
  const [pollType, setPollType] = useState<'data' | 'proposta'>('proposta');
  const [pollOptionsText, setPollOptionsText] = useState('Sì, approviamo\nNo, da rivedere\nMi astengo');
  const [pollVotesMap, setPollVotesMap] = useState<Record<string, PollVote[]>>({});
  const [editingPollId, setEditingPollId] = useState<string | null>(null);
  const [editPollTitle, setEditPollTitle] = useState('');
  const [editPollDesc, setEditPollDesc] = useState('');
  const [editPollType, setEditPollType] = useState<'data' | 'proposta'>('proposta');
  const [editPollOptionsText, setEditPollOptionsText] = useState('');
  const [editPollStatus, setEditPollStatus] = useState<'aperto' | 'chiuso'>('aperto');

  // People & Private PII profile
  const [privateProfile, setPrivateProfile] = useState<MemberPrivate>({
    ownerId: userUid,
    email: userEmail,
    phone: '',
    cardNumber: '',
    cardExpiry: '',
    emergencyNote: '',
  });
  const [privateLoaded, setPrivateLoaded] = useState(false);
  const [myCircle, setMyCircle] = useState<CircleId>('assemblea');
  const [myRole, setMyRole] = useState('Volontario');
  const [mySkillsText, setMySkillsText] = useState('');

  // External contact form & inline editing
  const [extName, setExtName] = useState('');
  const [extCat, setExtCat] = useState<ExternalContact['category']>('fornitore');
  const [extContact, setExtContact] = useState('');
  const [extNotes, setExtNotes] = useState('');
  const [editingContactId, setEditingContactId] = useState<string | null>(null);
  const [editContactName, setEditContactName] = useState('');
  const [editContactCat, setEditContactCat] = useState<ExternalContact['category']>('fornitore');
  const [editContactInfo, setEditContactInfo] = useState('');
  const [editContactNotes, setEditContactNotes] = useState('');

  const filteredAssemblies = useMemo(() => {
    const list =
      activeCircle === 'all' ? assemblies : assemblies.filter((a) => a.circle === activeCircle);
    return [...list].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [assemblies, activeCircle]);

  const filteredTasks = useMemo(
    () => (activeCircle === 'all' ? tasks : tasks.filter((t) => t.circle === activeCircle)),
    [tasks, activeCircle]
  );

  const filteredPolls = useMemo(
    () => (activeCircle === 'all' ? polls : polls.filter((p) => p.circle === activeCircle)),
    [polls, activeCircle]
  );

  const activeAssembly = useMemo(() => {
    if (selectedAssemblyId) {
      const found = filteredAssemblies.find((a) => a.id === selectedAssemblyId);
      if (found) return found;
    }
    return filteredAssemblies[0] ?? null;
  }, [filteredAssemblies, selectedAssemblyId]);

  const canEditActiveAssembly = !!activeAssembly && (activeAssembly.status !== 'approvato' || isAdmin);

  // Reset inline edit states when switching assemblies
  useEffect(() => {
    setEditingAsmHeader(false);
    setEditingOdgId(null);
    setEditingBlockId(null);
    setInsertAfterBlockId(null);
    setConfirmDeleteAsmId(null);
  }, [activeAssembly?.id]);

  useEffect(() => {
    const me = members.find((m) => m.uid === userUid);
    if (me) {
      setMyCircle(me.circle);
      setMyRole(me.roleLabel);
      setMySkillsText(me.skills.join(', '));
    }
  }, [members, userUid]);

  // Load private PII profile only when user visits People tab
  useEffect(() => {
    if (tab !== 'people' || privateLoaded || !auth.currentUser) return;
    let active = true;
    (async () => {
      try {
        const snap = await getDoc(doc(db, 'memberPrivate', userUid));
        if (active && snap.exists()) {
          setPrivateProfile(snap.data() as MemberPrivate);
        }
        if (active) setPrivateLoaded(true);
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `memberPrivate/${userUid}`);
      }
    })();
    return () => {
      active = false;
    };
  }, [tab, privateLoaded, userUid]);

  // Load votes for polls when viewing Polls tab
  useEffect(() => {
    if (tab !== 'polls' || filteredPolls.length === 0 || !auth.currentUser) return;
    let active = true;
    (async () => {
      const next: Record<string, PollVote[]> = {};
      for (const p of filteredPolls.slice(0, 10)) {
        try {
          const snap = await getDocs(collection(db, 'polls', p.id, 'votes'));
          next[p.id] = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PollVote, 'id'>) }));
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, `polls/${p.id}/votes`);
        }
      }
      if (active) setPollVotesMap(next);
    })();
    return () => {
      active = false;
    };
  }, [tab, filteredPolls]);

  // --- ASSEMBLY HANDLERS ---
  const handleCreateAssembly = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!asmTitle.trim()) return;
    const id = makeSafeId('asm');
    try {
      await setDoc(doc(db, 'assemblies', id), {
        title: asmTitle.trim().slice(0, 140),
        date: asmDate,
        circle: asmCircle,
        status: 'in_corso',
        odgItems: [],
        blocks: [{ id: makeSafeId('blk'), type: 'intestazione', content: 'Apertura e presenze' }],
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSelectedAssemblyId(id);
      setAsmTitle('');
      setShowNewAsm(false);
      onNotify('Assemblea creata e pronta per OdG e verbale live.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `assemblies/${id}`);
    }
  };

  const startEditAsmHeader = () => {
    if (!activeAssembly || !canEditActiveAssembly) return;
    setEditAsmTitle(activeAssembly.title);
    setEditAsmDate(activeAssembly.date);
    setEditAsmCircle(activeAssembly.circle);
    setEditAsmStatus(activeAssembly.status);
    setEditingAsmHeader(true);
  };

  const handleSaveAsmHeader = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAssembly || !editAsmTitle.trim()) return;
    try {
      await updateDoc(doc(db, 'assemblies', activeAssembly.id), {
        title: editAsmTitle.trim().slice(0, 140),
        date: editAsmDate || activeAssembly.date,
        circle: editAsmCircle,
        status: editAsmStatus,
        updatedAt: serverTimestamp(),
      });
      setEditingAsmHeader(false);
      onNotify('Intestazione assemblea aggiornata.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `assemblies/${activeAssembly.id}`);
    }
  };

  const handleDeleteAssembly = async (asm: Assembly) => {
    try {
      await deleteDoc(doc(db, 'assemblies', asm.id));
      setConfirmDeleteAsmId(null);
      if (selectedAssemblyId === asm.id) setSelectedAssemblyId('');
      onNotify('Assemblea eliminata.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `assemblies/${asm.id}`);
    }
  };

  const handleExportAssemblyMarkdown = (asm: Assembly) => {
    const lines: string[] = [
      `# ${asm.title}`,
      '',
      `- **Data:** ${asm.date}`,
      `- **Gruppo di Lavoro:** ${getCircleLabel(asm.circle)}`,
      `- **Stato:** ${asm.status}`,
      '',
      '## Ordine del Giorno',
      '',
      ...(asm.odgItems.length === 0
        ? ['_Nessun punto registrato_']
        : asm.odgItems.map(
            (o) => `- [${o.done ? 'x' : ' '}] ${o.title} (${o.minutes} min · ${o.proposer})`
          )),
      '',
      '## Verbale',
      '',
      ...asm.blocks.map((b) => {
        if (b.type === 'intestazione') return `### ${b.content}`;
        if (b.type === 'decisione') return `> **DECISIONE:** ${b.content}`;
        if (b.type === 'impegno') return `- [ ] **IMPEGNO:** ${b.content}`;
        return b.content;
      }),
      '',
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `verbale-${asm.date}-${asm.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}.md`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Verbale esportato in formato Markdown (.md).');
  };

  // --- ODG HANDLERS ---
  const saveOdgList = async (nextOdg: OdgItem[]) => {
    if (!activeAssembly || !canEditActiveAssembly) return;
    try {
      await updateDoc(doc(db, 'assemblies', activeAssembly.id), {
        odgItems: nextOdg.slice(0, 30),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `assemblies/${activeAssembly.id}`);
    }
  };

  const handleAddOdg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAssembly || !newOdgTitle.trim() || !canEditActiveAssembly) return;
    const nextItem: OdgItem = {
      id: makeSafeId('odg'),
      title: newOdgTitle.trim().slice(0, 120),
      minutes: Math.max(5, Math.min(180, Number(newOdgMins) || 15)),
      proposer: userName,
      done: false,
    };
    await saveOdgList([...activeAssembly.odgItems, nextItem]);
    setNewOdgTitle('');
  };

  const handleToggleOdg = async (odgId: string) => {
    if (!activeAssembly || !canEditActiveAssembly) return;
    const nextOdg = activeAssembly.odgItems.map((o) =>
      o.id === odgId ? { ...o, done: !o.done } : o
    );
    await saveOdgList(nextOdg);
  };

  const startEditOdg = (item: OdgItem) => {
    setEditingOdgId(item.id);
    setEditOdgTitle(item.title);
    setEditOdgMins(String(item.minutes));
    setEditOdgProposer(item.proposer);
  };

  const handleSaveOdgEdit = async (odgId: string) => {
    if (!activeAssembly || !editOdgTitle.trim()) return;
    const nextOdg = activeAssembly.odgItems.map((o) =>
      o.id === odgId
        ? {
            ...o,
            title: editOdgTitle.trim().slice(0, 120),
            minutes: Math.max(5, Math.min(180, Number(editOdgMins) || 15)),
            proposer: editOdgProposer.trim().slice(0, 60) || o.proposer,
          }
        : o
    );
    await saveOdgList(nextOdg);
    setEditingOdgId(null);
    onNotify('Punto OdG aggiornato.');
  };

  const handleMoveOdg = async (index: number, dir: -1 | 1) => {
    if (!activeAssembly || !canEditActiveAssembly) return;
    const target = index + dir;
    if (target < 0 || target >= activeAssembly.odgItems.length) return;
    const next = [...activeAssembly.odgItems];
    [next[index], next[target]] = [next[target], next[index]];
    await saveOdgList(next);
  };

  const handleDeleteOdg = async (odgId: string) => {
    if (!activeAssembly || !canEditActiveAssembly) return;
    await saveOdgList(activeAssembly.odgItems.filter((o) => o.id !== odgId));
    if (editingOdgId === odgId) setEditingOdgId(null);
    onNotify('Punto rimosso dall’OdG.');
  };

  const handlePromoteOdgToBlock = async (item: OdgItem) => {
    if (!activeAssembly || !canEditActiveAssembly) return;
    const block: MinuteBlock = {
      id: makeSafeId('blk'),
      type: 'intestazione',
      content: `${item.title} (${item.minutes} min)`,
    };
    await saveBlocksList([...activeAssembly.blocks, block]);
    onNotify('Punto OdG inserito come sezione nel verbale.');
  };

  // --- BLOCK HANDLERS (Full inline edit, reorder, insert-after, delete) ---
  const saveBlocksList = async (nextBlocks: MinuteBlock[]) => {
    if (!activeAssembly || !canEditActiveAssembly) return;
    try {
      await updateDoc(doc(db, 'assemblies', activeAssembly.id), {
        blocks: nextBlocks.slice(0, 60),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `assemblies/${activeAssembly.id}`);
    }
  };

  const handleAddBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAssembly || !newBlockText.trim() || !canEditActiveAssembly) return;
    const block: MinuteBlock = {
      id: makeSafeId('blk'),
      type: newBlockType,
      content: newBlockText.trim().slice(0, 800),
    };
    await saveBlocksList([...activeAssembly.blocks, block]);
    setNewBlockText('');
  };

  const startEditBlock = (block: MinuteBlock) => {
    if (!canEditActiveAssembly) return;
    setEditingBlockId(block.id);
    setEditBlockType(block.type);
    setEditBlockText(block.content);
  };

  const handleSaveBlockEdit = async (blockId: string) => {
    if (!activeAssembly || !editBlockText.trim()) return;
    const nextBlocks = activeAssembly.blocks.map((b) =>
      b.id === blockId
        ? { ...b, type: editBlockType, content: editBlockText.trim().slice(0, 800) }
        : b
    );
    await saveBlocksList(nextBlocks);
    setEditingBlockId(null);
    onNotify('Blocco del verbale aggiornato.');
  };

  const handleInsertBlockAfter = async (afterId: string) => {
    if (!activeAssembly || !insertBlockText.trim() || !canEditActiveAssembly) return;
    const idx = activeAssembly.blocks.findIndex((b) => b.id === afterId);
    const newBlk: MinuteBlock = {
      id: makeSafeId('blk'),
      type: insertBlockType,
      content: insertBlockText.trim().slice(0, 800),
    };
    const next = [...activeAssembly.blocks];
    next.splice(idx + 1, 0, newBlk);
    await saveBlocksList(next);
    setInsertAfterBlockId(null);
    setInsertBlockText('');
    onNotify('Nuovo blocco inserito.');
  };

  const handleMoveBlock = async (index: number, dir: -1 | 1) => {
    if (!activeAssembly || !canEditActiveAssembly) return;
    const target = index + dir;
    if (target < 0 || target >= activeAssembly.blocks.length) return;
    const next = [...activeAssembly.blocks];
    [next[index], next[target]] = [next[target], next[index]];
    await saveBlocksList(next);
  };

  const handleDeleteBlock = async (blockId: string) => {
    if (!activeAssembly || !canEditActiveAssembly) return;
    await saveBlocksList(activeAssembly.blocks.filter((b) => b.id !== blockId));
    if (editingBlockId === blockId) setEditingBlockId(null);
    onNotify('Blocco rimosso dal verbale.');
  };

  const handleConvertBlockToTask = async (block: MinuteBlock) => {
    if (!activeAssembly) return;
    const mentionMatch = block.content.match(/@([A-Za-zÀ-ÿ0-9_]+)/);
    const assigneeName = mentionMatch ? mentionMatch[1] : '';
    const taskId = makeSafeId('task');
    try {
      await setDoc(doc(db, 'tasks', taskId), {
        title:
          block.content.replace(/^@\S+\s*/, '').trim().slice(0, 160) || block.content.slice(0, 160),
        circle: activeAssembly.circle,
        assigneeName: assigneeName.slice(0, 80),
        dueDate: '',
        status: 'da_fare',
        sourceAssemblyId: activeAssembly.id,
        sourceEquipmentId: '',
        comments: [],
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (canEditActiveAssembly) {
        const nextBlocks = activeAssembly.blocks.map((b) =>
          b.id === block.id ? { ...b, linkedTaskId: taskId } : b
        );
        await updateDoc(doc(db, 'assemblies', activeAssembly.id), {
          blocks: nextBlocks,
          updatedAt: serverTimestamp(),
        });
      }
      onNotify('Impegno trasformato in card nella Bacheca Compiti.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `tasks/${taskId}`);
    }
  };

  const handleToggleApproveAssembly = async (nextStatus: Assembly['status']) => {
    if (!activeAssembly) return;
    try {
      await updateDoc(doc(db, 'assemblies', activeAssembly.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      onNotify(
        nextStatus === 'approvato'
          ? 'Verbale approvato e consolidato in archivio.'
          : 'Verbale riaperto per modifiche.'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `assemblies/${activeAssembly.id}`);
    }
  };

  // --- TASK HANDLERS ---
  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    const id = makeSafeId('task');
    try {
      await setDoc(doc(db, 'tasks', id), {
        title: newTaskTitle.trim().slice(0, 160),
        circle: newTaskCircle,
        assigneeName: newTaskAssignee.trim().slice(0, 80),
        dueDate: newTaskDue,
        status: 'da_fare',
        sourceAssemblyId: '',
        sourceEquipmentId: '',
        comments: [],
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNewTaskTitle('');
      setNewTaskAssignee('');
      setNewTaskDue('');
      onNotify('Compito aggiunto alla bacheca.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `tasks/${id}`);
    }
  };

  const startEditTask = (task: TaskItem) => {
    setEditingTaskId(task.id);
    setEditTaskTitle(task.title);
    setEditTaskCircle(task.circle);
    setEditTaskAssignee(task.assigneeName);
    setEditTaskDue(task.dueDate);
    setEditTaskStatus(task.status);
  };

  const handleSaveTaskEdit = async (task: TaskItem) => {
    if (!editTaskTitle.trim()) return;
    try {
      await updateDoc(doc(db, 'tasks', task.id), {
        title: editTaskTitle.trim().slice(0, 160),
        circle: editTaskCircle,
        assigneeName: editTaskAssignee.trim().slice(0, 80),
        dueDate: editTaskDue,
        status: editTaskStatus,
        updatedAt: serverTimestamp(),
      });
      setEditingTaskId(null);
      onNotify('Compito aggiornato.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `tasks/${task.id}`);
    }
  };

  const handleMoveTask = async (task: TaskItem, status: TaskItem['status']) => {
    try {
      await updateDoc(doc(db, 'tasks', task.id), {
        status,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `tasks/${task.id}`);
    }
  };

  const handleAddTaskComment = async (task: TaskItem) => {
    const text = (commentDrafts[task.id] || '').trim();
    if (!text) return;
    const nextComments = [
      ...task.comments,
      {
        id: makeSafeId('cmt'),
        authorName: userName,
        text: text.slice(0, 240),
        date: new Date().toLocaleDateString('it-IT'),
      },
    ].slice(0, 30);
    try {
      await updateDoc(doc(db, 'tasks', task.id), {
        comments: nextComments,
        updatedAt: serverTimestamp(),
      });
      setCommentDrafts((prev) => ({ ...prev, [task.id]: '' }));
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `tasks/${task.id}`);
    }
  };

  const handleDeleteTaskComment = async (task: TaskItem, commentId: string) => {
    try {
      await updateDoc(doc(db, 'tasks', task.id), {
        comments: task.comments.filter((c) => c.id !== commentId),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `tasks/${task.id}`);
    }
  };

  // --- POLL HANDLERS ---
  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    const opts = pollOptionsText
      .split('\n')
      .map((s) => s.trim().slice(0, 100))
      .filter(Boolean)
      .slice(0, 10);
    if (!pollTitle.trim() || opts.length < 2) return;
    const id = makeSafeId('poll');
    try {
      await setDoc(doc(db, 'polls', id), {
        title: pollTitle.trim().slice(0, 140),
        description: pollDesc.trim().slice(0, 400),
        circle: activeCircle === 'all' ? 'assemblea' : activeCircle,
        pollType,
        optionLabels: opts,
        status: 'aperto',
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setPollTitle('');
      setPollDesc('');
      setShowNewPoll(false);
      onNotify('Sondaggio asincrono pubblicato.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `polls/${id}`);
    }
  };

  const startEditPoll = (poll: PollItem) => {
    setEditingPollId(poll.id);
    setEditPollTitle(poll.title);
    setEditPollDesc(poll.description);
    setEditPollType(poll.pollType);
    setEditPollOptionsText(poll.optionLabels.join('\n'));
    setEditPollStatus(poll.status);
  };

  const handleSavePollEdit = async (poll: PollItem) => {
    const opts = editPollOptionsText
      .split('\n')
      .map((s) => s.trim().slice(0, 100))
      .filter(Boolean)
      .slice(0, 10);
    if (!editPollTitle.trim() || opts.length < 2) return;
    try {
      await updateDoc(doc(db, 'polls', poll.id), {
        title: editPollTitle.trim().slice(0, 140),
        description: editPollDesc.trim().slice(0, 400),
        pollType: editPollType,
        optionLabels: opts,
        status: editPollStatus,
        updatedAt: serverTimestamp(),
      });
      setEditingPollId(null);
      onNotify('Sondaggio aggiornato.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `polls/${poll.id}`);
    }
  };

  const handleVotePoll = async (poll: PollItem, optionIndex: number) => {
    if (poll.status !== 'aperto') return;
    const existingVotes = pollVotesMap[poll.id] || [];
    const myVote = existingVotes.find((v) => v.voterUid === userUid);
    const currentIndices = myVote?.selectedIndices || [];
    const nextIndices =
      poll.pollType === 'data'
        ? currentIndices.includes(optionIndex)
          ? currentIndices.filter((i) => i !== optionIndex)
          : [...currentIndices, optionIndex]
        : [optionIndex];

    try {
      await setDoc(doc(db, 'polls', poll.id, 'votes', userUid), {
        voterUid: userUid,
        voterName: userName.slice(0, 80),
        selectedIndices: nextIndices,
        updatedAt: serverTimestamp(),
      });
      const updatedVotes = [
        ...existingVotes.filter((v) => v.voterUid !== userUid),
        { id: userUid, voterUid: userUid, voterName: userName, selectedIndices: nextIndices },
      ];
      setPollVotesMap((prev) => ({ ...prev, [poll.id]: updatedVotes }));
      onNotify('Voto registrato.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `polls/${poll.id}/votes/${userUid}`);
    }
  };

  // --- PEOPLE & CONTACTS HANDLERS ---
  const handleSavePublicProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const skills = mySkillsText
      .split(',')
      .map((s) => s.trim().slice(0, 40))
      .filter(Boolean)
      .slice(0, 8);
    try {
      await updateDoc(doc(db, 'members', userUid), {
        circle: myCircle,
        roleLabel: myRole.trim().slice(0, 60) || 'Volontario',
        skills,
        updatedAt: serverTimestamp(),
      });
      onNotify('Profilo pubblico del collettivo aggiornato.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `members/${userUid}`);
    }
  };

  const handleSavePrivateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await setDoc(doc(db, 'memberPrivate', userUid), {
        ownerId: userUid,
        email: privateProfile.email.trim().slice(0, 120),
        phone: privateProfile.phone.trim().slice(0, 30),
        cardNumber: privateProfile.cardNumber.trim().slice(0, 40),
        cardExpiry: privateProfile.cardExpiry.trim().slice(0, 20),
        emergencyNote: privateProfile.emergencyNote.trim().slice(0, 200),
        updatedAt: serverTimestamp(),
      });
      onNotify('Dati privati di tesseramento salvati con accesso protetto.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `memberPrivate/${userUid}`);
    }
  };

  const handleAddExternalContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extName.trim()) return;
    const id = makeSafeId('ext');
    try {
      await setDoc(doc(db, 'externalContacts', id), {
        name: extName.trim().slice(0, 100),
        category: extCat,
        contactInfo: extContact.trim().slice(0, 140),
        notes: extNotes.trim().slice(0, 300),
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setExtName('');
      setExtContact('');
      setExtNotes('');
      onNotify('Contatto esterno aggiunto alla rubrica condivisa.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `externalContacts/${id}`);
    }
  };

  const startEditContact = (c: ExternalContact) => {
    setEditingContactId(c.id);
    setEditContactName(c.name);
    setEditContactCat(c.category);
    setEditContactInfo(c.contactInfo);
    setEditContactNotes(c.notes);
  };

  const handleSaveContactEdit = async (c: ExternalContact) => {
    if (!editContactName.trim()) return;
    try {
      await updateDoc(doc(db, 'externalContacts', c.id), {
        name: editContactName.trim().slice(0, 100),
        category: editContactCat,
        contactInfo: editContactInfo.trim().slice(0, 140),
        notes: editContactNotes.trim().slice(0, 300),
        updatedAt: serverTimestamp(),
      });
      setEditingContactId(null);
      onNotify('Contatto esterno aggiornato.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `externalContacts/${c.id}`);
    }
  };

  const totalOdgMinutes = activeAssembly
    ? activeAssembly.odgItems.reduce((sum, item) => sum + (Number(item.minutes) || 0), 0)
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            Governance, Assemblee & Persone
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Ordini del giorno collaborativi, verbali attivi modificabili blocco per blocco, compiti e sondaggi.
          </p>
        </div>

        <div className="w-full sm:w-auto flex items-center gap-1 p-1 bg-line/45 rounded-lg overflow-x-auto no-scrollbar">
          {(
            [
              ['assemblies', `Assemblee & Verbali (${filteredAssemblies.length})`],
              ['tasks', `Bacheca Compiti (${filteredTasks.length})`],
              ['polls', `Sondaggi (${filteredPolls.length})`],
              ['people', 'Anagrafica & Contatti'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === id
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'assemblies' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left column: Assembly list */}
          <div className="lg:col-span-4 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink">Archivio Assemblee</h2>
              <button
                type="button"
                onClick={() => setShowNewAsm((v) => !v)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90 transition-opacity whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Nuova assemblea
              </button>
            </div>

            {showNewAsm && (
              <form
                onSubmit={handleCreateAssembly}
                className="bg-surface border border-line rounded-xl p-4 space-y-3"
              >
                <input
                  type="text"
                  required
                  value={asmTitle}
                  onChange={(e) => setAsmTitle(e.target.value)}
                  placeholder="Titolo assemblea (es. Assemblea Plenaria Casale)..."
                  className="w-full px-3 py-2 text-sm bg-surface text-ink border border-line rounded-lg outline-none focus:border-brand"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    required
                    value={asmDate}
                    onChange={(e) => setAsmDate(e.target.value)}
                    className="px-3 py-2 text-xs font-mono bg-surface text-ink border border-line rounded-lg outline-none focus:border-brand"
                  />
                  <select
                    value={asmCircle}
                    onChange={(e) => setAsmCircle(e.target.value as CircleId)}
                    className="px-3 py-2 text-xs bg-surface text-ink border border-line rounded-lg outline-none focus:border-brand"
                  >
                    {CIRCLES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {getCircleLabel(c.id)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNewAsm(false)}
                    className="px-3 py-1.5 text-xs text-ink-muted hover:text-ink"
                  >
                    Annulla
                  </button>
                  <button
                    type="submit"
                    className="px-3 py-1.5 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90"
                  >
                    Crea
                  </button>
                </div>
              </form>
            )}

            <div className="bg-surface border border-line rounded-xl divide-y divide-line/60">
              {filteredAssemblies.length === 0 ? (
                <div className="p-6 text-sm text-ink-muted">
                  Nessuna assemblea registrata per questo gruppo. Crea la prima assemblea per iniziare l’OdG collaborativo.
                </div>
              ) : (
                filteredAssemblies.map((asm) => {
                  const selected = activeAssembly?.id === asm.id;
                  return (
                    <button
                      key={asm.id}
                      type="button"
                      onClick={() => setSelectedAssemblyId(asm.id)}
                      className={`w-full text-left p-4 transition-colors ${
                        selected ? 'bg-brand/8' : 'hover:bg-canvas'
                      }`}
                    >
                      <div className="text-sm font-medium text-ink">{asm.title}</div>
                      <div className="text-xs text-ink-muted mt-1 font-mono tabular-nums">
                        {asm.date} · {getCircleLabel(asm.circle)} ·{' '}
                        <span
                          className={
                            asm.status === 'approvato'
                              ? 'text-accent font-medium'
                              : 'text-warn font-medium'
                          }
                        >
                          {asm.status === 'approvato'
                            ? 'Approvato'
                            : asm.status === 'bozza'
                            ? 'Bozza'
                            : 'In corso'}
                        </span>
                      </div>
                      <div className="text-[11px] text-ink-muted mt-1 font-mono tabular-nums">
                        {asm.odgItems.length} punti OdG · {asm.blocks.length} blocchi
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right column: Active Assembly OdG + Full Block-Editable Active Minutes */}
          <div className="lg:col-span-8">
            {!activeAssembly ? (
              <div className="bg-surface border border-line rounded-xl p-10 text-center text-sm text-ink-muted">
                Seleziona un’assemblea a sinistra oppure creane una nuova.
              </div>
            ) : (
              <div className="bg-surface border border-line rounded-xl p-6 space-y-8">
                {/* Assembly Header (Editable) */}
                {editingAsmHeader ? (
                  <form
                    onSubmit={handleSaveAsmHeader}
                    className="p-4 rounded-xl border border-brand/30 bg-canvas space-y-3"
                  >
                    <div className="text-xs font-semibold text-brand">Modifica intestazione assemblea</div>
                    <input
                      type="text"
                      required
                      maxLength={140}
                      value={editAsmTitle}
                      onChange={(e) => setEditAsmTitle(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-surface text-ink border border-line rounded-lg outline-none focus:border-brand"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="date"
                        required
                        value={editAsmDate}
                        onChange={(e) => setEditAsmDate(e.target.value)}
                        className="px-3 py-2 text-xs font-mono bg-surface text-ink border border-line rounded-lg outline-none focus:border-brand"
                      />
                      <select
                        value={editAsmCircle}
                        onChange={(e) => setEditAsmCircle(e.target.value as CircleId)}
                        className="px-3 py-2 text-xs bg-surface text-ink border border-line rounded-lg outline-none focus:border-brand"
                      >
                        {CIRCLES.map((c) => (
                          <option key={c.id} value={c.id}>
                            {getCircleLabel(c.id)}
                          </option>
                        ))}
                      </select>
                      <select
                        value={editAsmStatus}
                        onChange={(e) => setEditAsmStatus(e.target.value as Assembly['status'])}
                        className="px-3 py-2 text-xs bg-surface text-ink border border-line rounded-lg outline-none focus:border-brand"
                      >
                        <option value="bozza">Bozza</option>
                        <option value="in_corso">In corso (attivo)</option>
                        <option value="approvato">Approvato</option>
                      </select>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingAsmHeader(false)}
                        className="px-3 py-1.5 text-xs text-ink-muted hover:text-ink"
                      >
                        Annulla
                      </button>
                      <button
                        type="submit"
                        className="px-3.5 py-1.5 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90"
                      >
                        Salva modifiche
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
                    <div className="min-w-0 flex-1">
                      <div className="text-xs text-ink-muted font-mono tabular-nums">
                        {activeAssembly.date} · {getCircleLabel(activeAssembly.circle)} ·{' '}
                        <span
                          className={
                            activeAssembly.status === 'approvato'
                              ? 'text-accent font-medium'
                              : 'text-warn font-medium'
                          }
                        >
                          {activeAssembly.status === 'approvato'
                            ? isAdmin
                              ? 'Approvato (modificabile da Admin)'
                              : 'Verbale approvato (sola lettura)'
                            : activeAssembly.status === 'bozza'
                            ? 'Bozza preparatoria'
                            : 'Verbale attivo'}
                        </span>
                      </div>
                      <h2 className="text-xl font-semibold text-ink mt-1">{activeAssembly.title}</h2>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleExportAssemblyMarkdown(activeAssembly)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink bg-surface border border-line rounded-lg hover:bg-canvas whitespace-nowrap"
                        title="Scarica verbale in Markdown"
                      >
                        <Download className="w-3.5 h-3.5 text-accent" />
                        Esporta .md
                      </button>

                      {canEditActiveAssembly && (
                        <button
                          type="button"
                          onClick={startEditAsmHeader}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink bg-surface border border-line rounded-lg hover:bg-canvas whitespace-nowrap"
                        >
                          <Pencil className="w-3.5 h-3.5 text-accent" />
                          Modifica
                        </button>
                      )}

                      {activeAssembly.status !== 'approvato' ? (
                        <button
                          type="button"
                          onClick={() => handleToggleApproveAssembly('approvato')}
                          className="px-3 py-1.5 text-xs font-medium text-brand border border-brand/30 rounded-lg hover:bg-brand/5 transition-colors whitespace-nowrap"
                        >
                          Approva verbale
                        </button>
                      ) : (
                        isAdmin && (
                          <button
                            type="button"
                            onClick={() => handleToggleApproveAssembly('in_corso')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-accent border border-accent/30 rounded-lg hover:bg-accent/5 whitespace-nowrap"
                          >
                            <Unlock className="w-3.5 h-3.5" />
                            Riapri
                          </button>
                        )
                      )}

                      {(activeAssembly.createdBy === userUid || isAdmin) && (
                        confirmDeleteAsmId === activeAssembly.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteAssembly(activeAssembly)}
                              className="px-2.5 py-1.5 text-xs font-medium text-white bg-danger rounded-lg hover:opacity-90"
                            >
                              Conferma elimina
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteAsmId(null)}
                              className="p-1.5 text-ink-muted hover:text-ink"
                              aria-label="Annulla eliminazione"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteAsmId(activeAssembly.id)}
                            aria-label="Elimina assemblea"
                            className="p-1.5 text-ink-muted hover:text-danger rounded-lg"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )
                      )}
                    </div>
                  </div>
                )}

                {/* Collaborative OdG (Every item editable, reorderable, deletable, promotable) */}
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-ink">
                      Ordine del Giorno Collaborativo
                    </h3>
                    <span className="text-xs font-mono tabular-nums text-ink-muted">
                      Durata stimata: {totalOdgMinutes} min
                    </span>
                  </div>

                  <div className="divide-y divide-line/60 border border-line rounded-lg">
                    {activeAssembly.odgItems.length === 0 ? (
                      <div className="p-4 text-xs text-ink-muted">
                        Nessun punto all’OdG. Chiunque può proporre un argomento qui sotto.
                      </div>
                    ) : (
                      activeAssembly.odgItems.map((item, idx) => (
                        <div key={item.id} className="px-4 py-3 text-sm">
                          {editingOdgId === item.id ? (
                            <div className="space-y-2">
                              <div className="flex flex-wrap gap-2">
                                <input
                                  type="text"
                                  value={editOdgTitle}
                                  onChange={(e) => setEditOdgTitle(e.target.value)}
                                  className="flex-1 min-w-[200px] px-2.5 py-1.5 text-sm bg-surface text-ink border border-brand/40 rounded-md outline-none focus:border-brand"
                                />
                                <input
                                  type="number"
                                  min={5}
                                  max={180}
                                  value={editOdgMins}
                                  onChange={(e) => setEditOdgMins(e.target.value)}
                                  className="w-20 px-2.5 py-1.5 text-xs font-mono bg-surface text-ink border border-line rounded-md"
                                  title="Minuti"
                                />
                                <input
                                  type="text"
                                  value={editOdgProposer}
                                  onChange={(e) => setEditOdgProposer(e.target.value)}
                                  placeholder="Proponente"
                                  className="w-32 px-2.5 py-1.5 text-xs bg-surface text-ink border border-line rounded-md"
                                />
                              </div>
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingOdgId(null)}
                                  className="px-2.5 py-1 text-xs text-ink-muted hover:text-ink"
                                >
                                  Annulla
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSaveOdgEdit(item.id)}
                                  className="px-3 py-1 text-xs font-medium text-brand-ink bg-brand rounded-md hover:opacity-90"
                                >
                                  Salva punto
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <label className="flex items-center gap-3 cursor-pointer min-w-0 flex-1">
                                <input
                                  type="checkbox"
                                  checked={item.done}
                                  disabled={!canEditActiveAssembly}
                                  onChange={() => handleToggleOdg(item.id)}
                                  className="w-4 h-4 accent-brand rounded shrink-0"
                                />
                                <span
                                  className={`${
                                    item.done ? 'line-through text-ink-muted' : 'text-ink'
                                  }`}
                                >
                                  {item.title}
                                </span>
                              </label>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="text-xs font-mono tabular-nums text-ink-muted mr-1 whitespace-nowrap">
                                  {item.minutes} min · {item.proposer}
                                </span>
                                {canEditActiveAssembly && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handlePromoteOdgToBlock(item)}
                                      title="Porta questo punto nel verbale come sezione"
                                      className="px-2 py-1 text-[11px] font-medium text-accent border border-accent/25 rounded hover:bg-accent/8 whitespace-nowrap inline-flex items-center gap-1"
                                    >
                                      <ArrowRight className="w-3 h-3" />
                                      Verbale
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => startEditOdg(item)}
                                      title="Modifica punto OdG"
                                      aria-label="Modifica punto OdG"
                                      className="p-1 text-ink-muted hover:text-ink rounded"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={idx === 0}
                                      onClick={() => handleMoveOdg(idx, -1)}
                                      title="Sposta su"
                                      aria-label="Sposta su"
                                      className="p-1 text-ink-muted hover:text-ink disabled:opacity-30 rounded"
                                    >
                                      <ArrowUp className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={idx === activeAssembly.odgItems.length - 1}
                                      onClick={() => handleMoveOdg(idx, 1)}
                                      title="Sposta giù"
                                      aria-label="Sposta giù"
                                      className="p-1 text-ink-muted hover:text-ink disabled:opacity-30 rounded"
                                    >
                                      <ArrowDown className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteOdg(item.id)}
                                      title="Elimina punto OdG"
                                      aria-label="Elimina punto OdG"
                                      className="p-1 text-ink-muted hover:text-danger rounded"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  {canEditActiveAssembly && (
                    <form onSubmit={handleAddOdg} className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={newOdgTitle}
                        onChange={(e) => setNewOdgTitle(e.target.value)}
                        placeholder="Aggiungi punto all’OdG..."
                        className="flex-1 min-w-[200px] px-3 py-2 text-sm bg-surface text-ink border border-line rounded-lg outline-none focus:border-brand"
                      />
                      <input
                        type="number"
                        min={5}
                        max={180}
                        value={newOdgMins}
                        onChange={(e) => setNewOdgMins(e.target.value)}
                        className="w-20 px-3 py-2 text-sm font-mono tabular-nums bg-surface text-ink border border-line rounded-lg outline-none focus:border-brand"
                        title="Minuti stimati"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2 text-xs font-medium text-white bg-accent rounded-lg hover:opacity-90 whitespace-nowrap"
                      >
                        Aggiungi punto
                      </button>
                    </form>
                  )}
                </section>

                {/* Active Minutes Block Editor (Every block editable inline, reorderable, insertable, deletable) */}
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-ink">
                      Verbale Attivo (ogni blocco modificabile)
                    </h3>
                    <span className="text-xs text-ink-muted">
                      Doppio clic su un blocco per modificarlo · Usa @Nome negli Impegni per creare una card
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {activeAssembly.blocks.length === 0 ? (
                      <div className="p-5 rounded-lg border border-dashed border-line text-xs text-ink-muted text-center">
                        Nessun blocco ancora presente. Aggiungi il primo blocco qui sotto o porta un punto dall’OdG.
                      </div>
                    ) : (
                      activeAssembly.blocks.map((block, idx) => (
                        <div key={block.id} className="space-y-2">
                          <div className="p-3.5 rounded-lg border border-line bg-canvas/70 space-y-2">
                            {editingBlockId === block.id ? (
                              <div className="space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <select
                                    value={editBlockType}
                                    onChange={(e) =>
                                      setEditBlockType(e.target.value as MinuteBlock['type'])
                                    }
                                    className="px-2.5 py-1.5 text-xs font-medium bg-surface text-ink border border-line rounded-md outline-none focus:border-brand"
                                  >
                                    <option value="intestazione">Intestazione / Sezione</option>
                                    <option value="testo">Testo / Nota</option>
                                    <option value="decisione">Decisione presa</option>
                                    <option value="impegno">Impegno operativo (@Nome)</option>
                                  </select>
                                  <span className="text-[11px] text-ink-muted">
                                    Ctrl+Invio per salvare
                                  </span>
                                </div>
                                <textarea
                                  rows={3}
                                  autoFocus
                                  value={editBlockText}
                                  onChange={(e) => setEditBlockText(e.target.value)}
                                  onKeyDown={(e) => {
                                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                                      e.preventDefault();
                                      handleSaveBlockEdit(block.id);
                                    }
                                  }}
                                  className="w-full px-3 py-2 text-sm bg-surface text-ink border border-brand/40 rounded-lg outline-none focus:border-brand leading-relaxed"
                                />
                                <div className="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setEditingBlockId(null)}
                                    className="px-3 py-1.5 text-xs text-ink-muted hover:text-ink"
                                  >
                                    Annulla
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleSaveBlockEdit(block.id)}
                                    className="px-3.5 py-1.5 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90"
                                  >
                                    Salva blocco
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex flex-wrap items-start justify-between gap-3">
                                <div
                                  onDoubleClick={() => startEditBlock(block)}
                                  className="space-y-1 min-w-0 flex-1 cursor-text"
                                  title={canEditActiveAssembly ? 'Doppio clic per modificare' : undefined}
                                >
                                  <div className="text-xs text-ink-muted">
                                    {block.type === 'intestazione' && (
                                      <span className="font-semibold text-ink">Sezione</span>
                                    )}
                                    {block.type === 'testo' && 'Nota'}
                                    {block.type === 'decisione' && (
                                      <span className="text-accent font-semibold">Decisione</span>
                                    )}
                                    {block.type === 'impegno' && (
                                      <span className="text-brand font-semibold">Impegno operativo</span>
                                    )}
                                  </div>
                                  <p
                                    className={
                                      block.type === 'intestazione'
                                        ? 'text-base font-semibold text-ink whitespace-pre-wrap'
                                        : 'text-sm text-ink leading-relaxed whitespace-pre-wrap'
                                    }
                                  >
                                    {block.content}
                                  </p>
                                </div>

                                <div className="flex flex-wrap items-center gap-1 shrink-0">
                                  {(block.type === 'impegno' || block.type === 'decisione') && (
                                    <div className="mr-1">
                                      {block.linkedTaskId ? (
                                        <span className="inline-flex items-center gap-1 text-xs font-medium text-accent">
                                          <Check className="w-3.5 h-3.5" />
                                          In Bacheca
                                        </span>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => handleConvertBlockToTask(block)}
                                          className="px-2.5 py-1 text-xs font-medium text-brand bg-surface border border-brand/30 rounded-md hover:bg-brand/5 transition-colors whitespace-nowrap"
                                        >
                                          Crea Task
                                        </button>
                                      )}
                                    </div>
                                  )}

                                  {canEditActiveAssembly && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => startEditBlock(block)}
                                        title="Modifica blocco"
                                        aria-label="Modifica blocco"
                                        className="p-1 text-ink-muted hover:text-ink rounded"
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setInsertAfterBlockId(
                                            insertAfterBlockId === block.id ? null : block.id
                                          );
                                          setInsertBlockType('testo');
                                          setInsertBlockText('');
                                        }}
                                        title="Inserisci un blocco sotto questo"
                                        aria-label="Inserisci blocco sotto"
                                        className="p-1 text-ink-muted hover:text-accent rounded"
                                      >
                                        <Plus className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={idx === 0}
                                        onClick={() => handleMoveBlock(idx, -1)}
                                        title="Sposta su"
                                        aria-label="Sposta su"
                                        className="p-1 text-ink-muted hover:text-ink disabled:opacity-30 rounded"
                                      >
                                        <ArrowUp className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={idx === activeAssembly.blocks.length - 1}
                                        onClick={() => handleMoveBlock(idx, 1)}
                                        title="Sposta giù"
                                        aria-label="Sposta giù"
                                        className="p-1 text-ink-muted hover:text-ink disabled:opacity-30 rounded"
                                      >
                                        <ArrowDown className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteBlock(block.id)}
                                        title="Elimina blocco"
                                        aria-label="Elimina blocco"
                                        className="p-1 text-ink-muted hover:text-danger rounded"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Quick inline insert-after box */}
                          {insertAfterBlockId === block.id && canEditActiveAssembly && (
                            <div className="ml-4 p-3 rounded-lg border border-accent/35 bg-surface flex flex-wrap items-center gap-2">
                              <select
                                value={insertBlockType}
                                onChange={(e) =>
                                  setInsertBlockType(e.target.value as MinuteBlock['type'])
                                }
                                className="px-2.5 py-1.5 text-xs bg-surface text-ink border border-line rounded-md"
                              >
                                <option value="testo">Testo / Nota</option>
                                <option value="intestazione">Intestazione</option>
                                <option value="decisione">Decisione</option>
                                <option value="impegno">Impegno (@Nome)</option>
                              </select>
                              <input
                                type="text"
                                autoFocus
                                value={insertBlockText}
                                onChange={(e) => setInsertBlockText(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleInsertBlockAfter(block.id);
                                  }
                                }}
                                placeholder="Nuovo blocco qui sotto..."
                                className="flex-1 min-w-[200px] px-2.5 py-1.5 text-sm bg-surface text-ink border border-line rounded-md outline-none focus:border-accent"
                              />
                              <button
                                type="button"
                                onClick={() => handleInsertBlockAfter(block.id)}
                                className="px-3 py-1.5 text-xs font-medium text-white bg-accent rounded-md hover:opacity-90"
                              >
                                Inserisci
                              </button>
                              <button
                                type="button"
                                onClick={() => setInsertAfterBlockId(null)}
                                className="p-1 text-ink-muted hover:text-ink"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  {canEditActiveAssembly && (
                    <form onSubmit={handleAddBlock} className="pt-2 space-y-2">
                      <div className="flex flex-wrap gap-2">
                        <select
                          value={newBlockType}
                          onChange={(e) => setNewBlockType(e.target.value as MinuteBlock['type'])}
                          className="px-3 py-2 text-xs font-medium border border-line rounded-lg bg-surface text-ink outline-none focus:border-brand"
                        >
                          <option value="testo">Testo / Nota</option>
                          <option value="intestazione">Intestazione</option>
                          <option value="decisione">Decisione presa</option>
                          <option value="impegno">Impegno (@Nome ...)</option>
                        </select>
                        <input
                          type="text"
                          value={newBlockText}
                          onChange={(e) => setNewBlockText(e.target.value)}
                          placeholder={
                            newBlockType === 'impegno'
                              ? '@Giulia ordinare 3 casse birra entro giovedì...'
                              : 'Scrivi un blocco del verbale e premi Invio...'
                          }
                          className="flex-1 min-w-[220px] px-3 py-2 text-sm bg-surface text-ink border border-line rounded-lg outline-none focus:border-brand"
                        />
                        <button
                          type="submit"
                          className="px-4 py-2 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90 whitespace-nowrap"
                        >
                          Inserisci blocco
                        </button>
                      </div>
                    </form>
                  )}
                </section>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'tasks' && (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateTask}
            className="bg-surface border border-line rounded-xl p-4 flex flex-wrap items-center gap-3"
          >
            <input
              type="text"
              required
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder="Nuovo compito operativo..."
              className="flex-1 min-w-[220px] px-3 py-2 text-sm bg-surface text-ink border border-line rounded-lg outline-none focus:border-brand"
            />
            <select
              value={newTaskCircle}
              onChange={(e) => setNewTaskCircle(e.target.value as CircleId)}
              className="px-3 py-2 text-xs border border-line rounded-lg bg-surface text-ink"
            >
              {CIRCLES.map((c) => (
                <option key={c.id} value={c.id}>
                  {getCircleLabel(c.id)}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={newTaskAssignee}
              onChange={(e) => setNewTaskAssignee(e.target.value)}
              placeholder="Referente (@Nome)"
              className="w-40 px-3 py-2 text-xs bg-surface text-ink border border-line rounded-lg"
            />
            <input
              type="date"
              value={newTaskDue}
              onChange={(e) => setNewTaskDue(e.target.value)}
              className="px-3 py-2 text-xs font-mono bg-surface text-ink border border-line rounded-lg"
            />
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90 whitespace-nowrap"
            >
              Aggiungi compito
            </button>
          </form>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {(
              [
                ['da_fare', 'Da fare'],
                ['in_corso', 'In corso'],
                ['fatto', 'Completati'],
              ] as const
            ).map(([colStatus, colLabel]) => {
              const colTasks = filteredTasks.filter((t) => t.status === colStatus);
              return (
                <div key={colStatus} className="space-y-3">
                  <div className="flex items-center justify-between border-b border-line pb-2">
                    <h3 className="text-sm font-semibold text-ink">{colLabel}</h3>
                    <span className="text-xs font-mono tabular-nums text-ink-muted">
                      {colTasks.length}
                    </span>
                  </div>

                  {colTasks.length === 0 ? (
                    <div className="p-6 text-xs text-ink-muted bg-surface border border-line rounded-xl">
                      Nessun compito in questa colonna.
                    </div>
                  ) : (
                    colTasks.map((task) => (
                      <div
                        key={task.id}
                        className="bg-surface border border-line rounded-xl p-4 space-y-3"
                      >
                        {editingTaskId === task.id ? (
                          <div className="space-y-2.5">
                            <input
                              type="text"
                              value={editTaskTitle}
                              onChange={(e) => setEditTaskTitle(e.target.value)}
                              className="w-full px-2.5 py-1.5 text-sm bg-surface text-ink border border-brand/40 rounded-md outline-none focus:border-brand"
                            />
                            <div className="grid grid-cols-2 gap-2">
                              <select
                                value={editTaskCircle}
                                onChange={(e) => setEditTaskCircle(e.target.value as CircleId)}
                                className="px-2 py-1.5 text-xs bg-surface text-ink border border-line rounded-md"
                              >
                                {CIRCLES.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {getCircleLabel(c.id)}
                                  </option>
                                ))}
                              </select>
                              <select
                                value={editTaskStatus}
                                onChange={(e) =>
                                  setEditTaskStatus(e.target.value as TaskItem['status'])
                                }
                                className="px-2 py-1.5 text-xs bg-surface text-ink border border-line rounded-md"
                              >
                                <option value="da_fare">Da fare</option>
                                <option value="in_corso">In corso</option>
                                <option value="fatto">Completato</option>
                              </select>
                              <input
                                type="text"
                                value={editTaskAssignee}
                                onChange={(e) => setEditTaskAssignee(e.target.value)}
                                placeholder="Referente"
                                className="px-2 py-1.5 text-xs bg-surface text-ink border border-line rounded-md"
                              />
                              <input
                                type="date"
                                value={editTaskDue}
                                onChange={(e) => setEditTaskDue(e.target.value)}
                                className="px-2 py-1.5 text-xs font-mono bg-surface text-ink border border-line rounded-md"
                              />
                            </div>
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingTaskId(null)}
                                className="px-2.5 py-1 text-xs text-ink-muted hover:text-ink"
                              >
                                Annulla
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSaveTaskEdit(task)}
                                className="px-3 py-1 text-xs font-medium text-brand-ink bg-brand rounded-md"
                              >
                                Salva
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div className="text-xs text-ink-muted">
                              {getCircleLabel(task.circle)}
                              {task.assigneeName ? ` · ${task.assigneeName}` : ''}
                              {task.dueDate ? ` · entro ${task.dueDate}` : ''}
                              {task.sourceAssemblyId ? ' · da Verbale' : ''}
                              {task.sourceEquipmentId ? ' · da Guasto' : ''}
                            </div>
                            <div className="text-sm font-medium text-ink mt-1">{task.title}</div>
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-line/60">
                          <div className="flex items-center gap-2">
                            {colStatus !== 'da_fare' && (
                              <button
                                type="button"
                                onClick={() => handleMoveTask(task, 'da_fare')}
                                className="text-xs text-ink-muted hover:text-ink"
                              >
                                Da fare
                              </button>
                            )}
                            {colStatus !== 'in_corso' && (
                              <button
                                type="button"
                                onClick={() => handleMoveTask(task, 'in_corso')}
                                className="text-xs text-warn hover:underline"
                              >
                                Avvia
                              </button>
                            )}
                            {colStatus !== 'fatto' && (
                              <button
                                type="button"
                                onClick={() => handleMoveTask(task, 'fatto')}
                                className="text-xs font-medium text-accent hover:underline"
                              >
                                Completa
                              </button>
                            )}
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEditTask(task)}
                              aria-label="Modifica compito"
                              className="p-1 text-ink-muted hover:text-ink rounded"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            {(task.createdBy === userUid || isAdmin) && (
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await deleteDoc(doc(db, 'tasks', task.id));
                                    onNotify('Compito eliminato.');
                                  } catch (err) {
                                    handleFirestoreError(err, OperationType.DELETE, `tasks/${task.id}`);
                                  }
                                }}
                                aria-label="Elimina compito"
                                className="p-1 text-ink-muted hover:text-danger rounded"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Contextual comments */}
                        <div className="space-y-2 pt-2 border-t border-line/60">
                          {task.comments.map((c) => (
                            <div
                              key={c.id}
                              className="text-xs text-ink-muted flex items-start justify-between gap-2"
                            >
                              <div>
                                <span className="font-medium text-ink">{c.authorName}</span> ·{' '}
                                {c.date}: {c.text}
                              </div>
                              <button
                                type="button"
                                onClick={() => handleDeleteTaskComment(task, c.id)}
                                aria-label="Elimina commento"
                                className="text-ink-muted hover:text-danger shrink-0"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={commentDrafts[task.id] || ''}
                              onChange={(e) =>
                                setCommentDrafts((prev) => ({ ...prev, [task.id]: e.target.value }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleAddTaskComment(task);
                                }
                              }}
                              placeholder="Aggiungi commento..."
                              className="flex-1 px-2.5 py-1.5 text-xs bg-surface text-ink border border-line rounded-md outline-none focus:border-brand"
                            />
                            <button
                              type="button"
                              onClick={() => handleAddTaskComment(task)}
                              aria-label="Invia commento"
                              className="p-1.5 text-brand hover:bg-brand/10 rounded-md"
                            >
                              <Send className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'polls' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-ink-muted">
              Vota date di riunioni o proposte operative senza intasare le chat.
            </p>
            <button
              type="button"
              onClick={() => setShowNewPoll((v) => !v)}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90 whitespace-nowrap"
            >
              <Vote className="w-3.5 h-3.5" />
              Nuovo sondaggio
            </button>
          </div>

          {showNewPoll && (
            <form
              onSubmit={handleCreatePoll}
              className="bg-surface border border-line rounded-xl p-5 space-y-4 max-w-2xl"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  value={pollTitle}
                  onChange={(e) => setPollTitle(e.target.value)}
                  placeholder="Titolo proposta o scelta data..."
                  className="sm:col-span-2 px-3 py-2 text-sm bg-surface text-ink border border-line rounded-lg"
                />
                <select
                  value={pollType}
                  onChange={(e) => setPollType(e.target.value as 'data' | 'proposta')}
                  className="px-3 py-2 text-xs border border-line rounded-lg bg-surface text-ink"
                >
                  <option value="proposta">Proposta (scelta singola)</option>
                  <option value="data">Date riunione (scelta multipla)</option>
                </select>
              </div>
              <input
                type="text"
                value={pollDesc}
                onChange={(e) => setPollDesc(e.target.value)}
                placeholder="Breve contesto o note..."
                className="w-full px-3 py-2 text-sm bg-surface text-ink border border-line rounded-lg"
              />
              <div>
                <label className="block text-xs font-medium text-ink-muted mb-1">
                  Opzioni (una per riga, min 2)
                </label>
                <textarea
                  rows={3}
                  value={pollOptionsText}
                  onChange={(e) => setPollOptionsText(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-surface text-ink border border-line rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewPoll(false)}
                  className="px-3 py-1.5 text-xs text-ink-muted"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90"
                >
                  Pubblica sondaggio
                </button>
              </div>
            </form>
          )}

          {filteredPolls.length === 0 ? (
            <div className="bg-surface border border-line rounded-xl p-8 text-sm text-ink-muted">
              Nessun sondaggio aperto. Crea un sondaggio per decidere una data o una proposta operativa.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {filteredPolls.map((poll) => {
                const votes = pollVotesMap[poll.id] || [];
                const myVote = votes.find((v) => v.voterUid === userUid);
                const canEditPoll = isAdmin || (poll.createdBy === userUid && poll.status === 'aperto');

                return (
                  <div
                    key={poll.id}
                    className="bg-surface border border-line rounded-xl p-5 space-y-4"
                  >
                    {editingPollId === poll.id ? (
                      <div className="space-y-3">
                        <div className="text-xs font-semibold text-brand">Modifica sondaggio</div>
                        <input
                          type="text"
                          value={editPollTitle}
                          onChange={(e) => setEditPollTitle(e.target.value)}
                          className="w-full px-3 py-2 text-sm bg-surface text-ink border border-line rounded-lg"
                        />
                        <input
                          type="text"
                          value={editPollDesc}
                          onChange={(e) => setEditPollDesc(e.target.value)}
                          placeholder="Descrizione..."
                          className="w-full px-3 py-2 text-xs bg-surface text-ink border border-line rounded-lg"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <select
                            value={editPollType}
                            onChange={(e) =>
                              setEditPollType(e.target.value as 'data' | 'proposta')
                            }
                            className="px-2.5 py-1.5 text-xs bg-surface text-ink border border-line rounded-lg"
                          >
                            <option value="proposta">Proposta (scelta singola)</option>
                            <option value="data">Date (scelta multipla)</option>
                          </select>
                          <select
                            value={editPollStatus}
                            onChange={(e) =>
                              setEditPollStatus(e.target.value as 'aperto' | 'chiuso')
                            }
                            className="px-2.5 py-1.5 text-xs bg-surface text-ink border border-line rounded-lg"
                          >
                            <option value="aperto">Aperto</option>
                            <option value="chiuso">Chiuso</option>
                          </select>
                        </div>
                        <textarea
                          rows={3}
                          value={editPollOptionsText}
                          onChange={(e) => setEditPollOptionsText(e.target.value)}
                          className="w-full px-3 py-2 text-xs bg-surface text-ink border border-line rounded-lg"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingPollId(null)}
                            className="px-3 py-1.5 text-xs text-ink-muted"
                          >
                            Annulla
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSavePollEdit(poll)}
                            className="px-3.5 py-1.5 text-xs font-medium text-brand-ink bg-brand rounded-lg"
                          >
                            Salva sondaggio
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="text-xs text-ink-muted">
                              {getCircleLabel(poll.circle)} ·{' '}
                              {poll.pollType === 'data' ? 'Scelta multipla date' : 'Voto proposta'} ·{' '}
                              <span
                                className={
                                  poll.status === 'aperto'
                                    ? 'text-accent font-medium'
                                    : 'text-ink-muted font-medium'
                                }
                              >
                                {poll.status === 'aperto' ? 'Aperto' : 'Chiuso'}
                              </span>
                            </div>
                            <h3 className="text-base font-semibold text-ink mt-1">{poll.title}</h3>
                            {poll.description && (
                              <p className="text-xs text-ink-muted mt-1">{poll.description}</p>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {canEditPoll && (
                              <button
                                type="button"
                                onClick={() => startEditPoll(poll)}
                                aria-label="Modifica sondaggio"
                                className="p-1.5 text-ink-muted hover:text-ink rounded"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {poll.status === 'aperto' && (poll.createdBy === userUid || isAdmin) && (
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await updateDoc(doc(db, 'polls', poll.id), {
                                      status: 'chiuso',
                                      updatedAt: serverTimestamp(),
                                    });
                                    onNotify('Sondaggio chiuso.');
                                  } catch (err) {
                                    handleFirestoreError(err, OperationType.UPDATE, `polls/${poll.id}`);
                                  }
                                }}
                                className="px-2 py-1 text-xs text-ink-muted hover:text-ink whitespace-nowrap"
                              >
                                Chiudi
                              </button>
                            )}
                            {(poll.createdBy === userUid || isAdmin) && (
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await deleteDoc(doc(db, 'polls', poll.id));
                                    onNotify('Sondaggio eliminato.');
                                  } catch (err) {
                                    handleFirestoreError(err, OperationType.DELETE, `polls/${poll.id}`);
                                  }
                                }}
                                aria-label="Elimina sondaggio"
                                className="p-1.5 text-ink-muted hover:text-danger rounded"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="space-y-2">
                          {poll.optionLabels.map((label, idx) => {
                            const count = votes.filter((v) => v.selectedIndices.includes(idx)).length;
                            const pct = votes.length > 0 ? Math.round((count / votes.length) * 100) : 0;
                            const isMine = myVote?.selectedIndices.includes(idx);
                            return (
                              <button
                                key={idx}
                                type="button"
                                disabled={poll.status !== 'aperto'}
                                onClick={() => handleVotePoll(poll, idx)}
                                className={`w-full text-left p-3 rounded-lg border transition-colors ${
                                  isMine
                                    ? 'border-brand bg-brand/6'
                                    : 'border-line hover:bg-canvas'
                                }`}
                              >
                                <div className="flex items-center justify-between text-sm">
                                  <span className="font-medium text-ink">{label}</span>
                                  <span className="text-xs font-mono tabular-nums text-ink-muted">
                                    {count} voti ({pct}%)
                                  </span>
                                </div>
                                <div className="mt-2 h-1.5 bg-line/60 rounded-full overflow-hidden">
                                  <div
                                    className="h-full bg-accent transition-all"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </button>
                            );
                          })}
                        </div>

                        <div className="text-xs text-ink-muted">
                          Partecipanti ({votes.length}):{' '}
                          {votes.map((v) => v.voterName).join(', ') || 'Nessun voto ancora'}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'people' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Collective Directory */}
          <div className="lg:col-span-7 space-y-6">
            <div className="bg-surface border border-line rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-line flex items-center justify-between">
                <h2 className="text-sm font-semibold text-ink">
                  Attivisti & Volontari ({members.length})
                </h2>
                <span className="text-xs text-ink-muted">Solo dati operativi pubblici</span>
              </div>
              <div className="divide-y divide-line/60">
                {members.map((m) => (
                  <div key={m.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-medium text-ink">{m.displayName}</div>
                      <div className="text-xs text-ink-muted mt-0.5">
                        {getCircleLabel(m.circle)} · {m.roleLabel}
                        {m.skills.length > 0 ? ` · ${m.skills.join(', ')}` : ''}
                      </div>
                    </div>
                    <span className="text-xs text-accent font-medium whitespace-nowrap">
                      {m.isActive ? 'Attivo' : 'Pausa'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* External Contacts (Full inline edit & delete) */}
            <div className="bg-surface border border-line rounded-xl p-5 space-y-4">
              <h2 className="text-sm font-semibold text-ink">
                Contatti Esterni Utili (Fornitori, Tecnici, Artisti, Insegnanti)
              </h2>
              <form onSubmit={handleAddExternalContact} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={extName}
                  onChange={(e) => setExtName(e.target.value)}
                  placeholder="Nome fornitore / tecnico..."
                  className="px-3 py-2 text-xs bg-surface text-ink border border-line rounded-lg"
                />
                <select
                  value={extCat}
                  onChange={(e) => setExtCat(e.target.value as ExternalContact['category'])}
                  className="px-3 py-2 text-xs border border-line rounded-lg bg-surface text-ink"
                >
                  <option value="fornitore">Fornitore</option>
                  <option value="tecnico">Tecnico</option>
                  <option value="artista">Artista</option>
                  <option value="insegnante">Insegnante</option>
                </select>
                <input
                  type="text"
                  value={extContact}
                  onChange={(e) => setExtContact(e.target.value)}
                  placeholder="Telefono o email operativa"
                  className="px-3 py-2 text-xs bg-surface text-ink border border-line rounded-lg"
                />
                <input
                  type="text"
                  value={extNotes}
                  onChange={(e) => setExtNotes(e.target.value)}
                  placeholder="Note (es. consegna birra giovedì)"
                  className="px-3 py-2 text-xs bg-surface text-ink border border-line rounded-lg"
                />
                <div className="sm:col-span-2 flex justify-end">
                  <button
                    type="submit"
                    className="px-3.5 py-2 text-xs font-medium text-white bg-accent rounded-lg hover:opacity-90"
                  >
                    Salva contatto esterno
                  </button>
                </div>
              </form>

              <div className="divide-y divide-line/60 border-t border-line pt-2">
                {contacts.length === 0 ? (
                  <p className="py-3 text-xs text-ink-muted">Nessun contatto esterno registrato.</p>
                ) : (
                  contacts.map((c) => (
                    <div key={c.id} className="py-2.5 text-xs">
                      {editingContactId === c.id ? (
                        <div className="space-y-2 p-2.5 rounded-lg bg-canvas border border-line">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={editContactName}
                              onChange={(e) => setEditContactName(e.target.value)}
                              className="px-2.5 py-1.5 text-xs bg-surface text-ink border border-line rounded-md"
                            />
                            <select
                              value={editContactCat}
                              onChange={(e) =>
                                setEditContactCat(e.target.value as ExternalContact['category'])
                              }
                              className="px-2.5 py-1.5 text-xs bg-surface text-ink border border-line rounded-md"
                            >
                              <option value="fornitore">Fornitore</option>
                              <option value="tecnico">Tecnico</option>
                              <option value="artista">Artista</option>
                              <option value="insegnante">Insegnante</option>
                            </select>
                            <input
                              type="text"
                              value={editContactInfo}
                              onChange={(e) => setEditContactInfo(e.target.value)}
                              placeholder="Contatto"
                              className="px-2.5 py-1.5 text-xs bg-surface text-ink border border-line rounded-md"
                            />
                            <input
                              type="text"
                              value={editContactNotes}
                              onChange={(e) => setEditContactNotes(e.target.value)}
                              placeholder="Note"
                              className="px-2.5 py-1.5 text-xs bg-surface text-ink border border-line rounded-md"
                            />
                          </div>
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingContactId(null)}
                              className="px-2.5 py-1 text-xs text-ink-muted"
                            >
                              Annulla
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveContactEdit(c)}
                              className="px-3 py-1 text-xs font-medium text-brand-ink bg-brand rounded-md"
                            >
                              Salva
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-4">
                          <div>
                            <span className="font-medium text-ink">{c.name}</span> ·{' '}
                            <span className="text-ink-muted">{c.category}</span>
                            <div className="text-ink-muted mt-0.5">
                              {c.contactInfo} {c.notes ? `· ${c.notes}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => startEditContact(c)}
                              aria-label="Modifica contatto"
                              className="p-1 text-ink-muted hover:text-ink rounded"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            {(c.createdBy === userUid || isAdmin) && (
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await deleteDoc(doc(db, 'externalContacts', c.id));
                                    onNotify('Contatto rimosso.');
                                  } catch (err) {
                                    handleFirestoreError(
                                      err,
                                      OperationType.DELETE,
                                      `externalContacts/${c.id}`
                                    );
                                  }
                                }}
                                aria-label="Elimina contatto"
                                className="p-1 text-ink-muted hover:text-danger rounded"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Right column: My Public Role + Isolated Private PII / Tesseramento */}
          <div className="lg:col-span-5 space-y-6">
            <form
              onSubmit={handleSavePublicProfile}
              className="bg-surface border border-line rounded-xl p-5 space-y-4"
            >
              <h2 className="text-sm font-semibold text-ink">Il Mio Profilo Operativo</h2>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs text-ink-muted mb-1">
                    Gruppo di Lavoro principale
                  </label>
                  <select
                    value={myCircle}
                    onChange={(e) => setMyCircle(e.target.value as CircleId)}
                    className="w-full px-3 py-2 text-sm border border-line rounded-lg bg-surface text-ink"
                  >
                    {CIRCLES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {getCircleLabel(c.id)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-ink-muted mb-1">Ruolo leggero</label>
                  <input
                    type="text"
                    value={myRole}
                    onChange={(e) => setMyRole(e.target.value)}
                    placeholder="Es. Volontario, Referente Taverna, Insegnante..."
                    className="w-full px-3 py-2 text-sm bg-surface text-ink border border-line rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs text-ink-muted mb-1">
                    Competenze utili (separate da virgola)
                  </label>
                  <input
                    type="text"
                    value={mySkillsText}
                    onChange={(e) => setMySkillsText(e.target.value)}
                    placeholder="Es. Impianto audio, Cucina, Grafica, Meccanica bici"
                    className="w-full px-3 py-2 text-sm bg-surface text-ink border border-line rounded-lg"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90"
              >
                Aggiorna profilo pubblico
              </button>
            </form>

            <form
              onSubmit={handleSavePrivateProfile}
              className="bg-surface border border-line rounded-xl p-5 space-y-4"
            >
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-brand" />
                <h2 className="text-sm font-semibold text-ink">Scheda Privata & Tesseramento</h2>
              </div>
              <p className="text-xs text-ink-muted leading-relaxed">
                Questi dati sono isolati in una raccolta separata e protetta: visibili solo a te e agli amministratori incaricati del tesseramento.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="email"
                  value={privateProfile.email}
                  onChange={(e) => setPrivateProfile({ ...privateProfile, email: e.target.value })}
                  placeholder="Email personale"
                  className="px-3 py-2 text-xs bg-surface text-ink border border-line rounded-lg"
                />
                <input
                  type="tel"
                  value={privateProfile.phone}
                  onChange={(e) => setPrivateProfile({ ...privateProfile, phone: e.target.value })}
                  placeholder="Telefono"
                  className="px-3 py-2 text-xs bg-surface text-ink border border-line rounded-lg"
                />
                <input
                  type="text"
                  value={privateProfile.cardNumber}
                  onChange={(e) =>
                    setPrivateProfile({ ...privateProfile, cardNumber: e.target.value })
                  }
                  placeholder="Numero Tessera Associativa"
                  className="px-3 py-2 text-xs bg-surface text-ink border border-line rounded-lg font-mono"
                />
                <input
                  type="date"
                  value={privateProfile.cardExpiry}
                  onChange={(e) =>
                    setPrivateProfile({ ...privateProfile, cardExpiry: e.target.value })
                  }
                  className="px-3 py-2 text-xs bg-surface text-ink border border-line rounded-lg font-mono"
                />
                <input
                  type="text"
                  value={privateProfile.emergencyNote}
                  onChange={(e) =>
                    setPrivateProfile({ ...privateProfile, emergencyNote: e.target.value })
                  }
                  placeholder="Contatto di emergenza o note assicurative"
                  className="sm:col-span-2 px-3 py-2 text-xs bg-surface text-ink border border-line rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-accent rounded-lg hover:opacity-90"
              >
                Salva dati privati
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
