'use client';
import {
    DndContext,
    closestCenter,
    KeyboardSensor,
    PointerSensor,
    useSensor,
    useSensors,
    DragEndEvent,
} from '@dnd-kit/core';
import {
    arrayMove,
    SortableContext,
    sortableKeyboardCoordinates,
    useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { signInAnonymously } from 'firebase/auth';
import { addDoc, collection, deleteDoc, doc, getDocs, onSnapshot, orderBy, query, serverTimestamp, Timestamp, updateDoc, where } from 'firebase/firestore';
import { AlertCircle, ArrowDown, ArrowUp, BarChart3, Bot, BrainCircuit, CheckCircle, ChevronDown, ChevronRight, ClipboardList, Code, Database, FileText, Film, Globe, Grid, Image, Info, Key, Layout, Leaf, LogOut, Monitor, MoreHorizontal, Notebook, Save, Search, Star, User as UserIcon, Users, Wrench, X } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';

// Imports
import AdminSpreadsheet from '@/components/Shared/AdminSpreadsheet';
import LayoutWrapper from '@/components/Shared/LayoutWrapper';
import { appId, auth, db } from '@/lib/firebase';
// 假設你已經建立了以下組件，若無請將原程式碼貼回或建立對應檔案
import LoginScreen from '@/components/Shared/LoginScreen';
import Modal from '@/components/Shared/Modal';
import ToolRenderer from '@/components/Shared/ToolRenderer';
import { Category, Group, Role, Tool, User } from '@/types';
import { MemberSelector, PermissionSelector } from './Shared/Selectors';

type ActiveTab = 'dashboard' | 'online-users' | 'admin-cats' | 'admin-tools' | 'admin-groups' | 'admin-users';

// 使用者心跳間隔與在線判定門檻（毫秒）
const PRESENCE_HEARTBEAT_MS = 30_000;
const PRESENCE_ONLINE_WINDOW_MS = 90_000;

const TOOL_ICONS: { key: string; label: string; icon: React.ElementType }[] = [
    { key: 'notebook', label: 'NoteBookLM', icon: Notebook },
    { key: 'xmind', label: 'XMind', icon: BrainCircuit },
    { key: 'analysis', label: '分析', icon: BarChart3 },
    { key: 'project', label: '專案', icon: ClipboardList },
    { key: 'document', label: '文件', icon: FileText },
    { key: 'data', label: '資料', icon: Database },
    { key: 'tool', label: '工具', icon: Wrench },
    { key: 'media', label: '影音', icon: Film },
    { key: 'ai', label: 'AI', icon: Bot },
    { key: 'info', label: '資訊', icon: Info },
    { key: 'customer', label: '客戶', icon: Users },
    { key: 'image', label: '圖片', icon: Image },
    { key: 'system', label: '系統', icon: Monitor },
    { key: 'important', label: '重要', icon: Star },
    { key: 'other', label: '其他', icon: MoreHorizontal },
];

const getToolIcon = (tool: Tool) => {
    const found = TOOL_ICONS.find(i => i.key === tool.icon);
    if (found) return found.icon;
    return tool.type === 'url' || tool.type === 'url_new_tab' ? Globe : Code;
};

const getLastSeenMs = (user: User): number | null => {
    const ts = user.lastSeenAt;
    if (!ts) return null;
    if (typeof ts.toMillis === 'function') return ts.toMillis();
    if (typeof ts.seconds === 'number') return ts.seconds * 1000;
    return null;
};

const formatLastSeen = (user: User, now: number): string => {
    const ms = getLastSeenMs(user);
    if (!ms) return '尚無上線紀錄';
    const diffSec = Math.max(0, Math.floor((now - ms) / 1000));
    if (diffSec < 60) return '剛剛';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分鐘前`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小時前`;
    return new Date(ms).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};

const roleLabel = (role: Role) => role === 'admin' ? '管理員' : role === 'powerUser' ? '高階使用者' : '一般使用者';

const SortableToolItem = ({ id, tool, handleToolClick }: { id: string, tool: Tool, handleToolClick: (tool: Tool) => void }) => {
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
    } = useSortable({ id });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
    };

    return (
        <div
            ref={setNodeRef}
            style={style}
            {...attributes}
            {...listeners}
            onClick={() => handleToolClick(tool)}
            className="bg-white dark:bg-[#1a202c] p-4 rounded-xl shadow cursor-pointer hover:scale-105 transition flex flex-col items-center"
        >
            <div className="w-12 h-12 bg-green-50 rounded-lg flex items-center justify-center mb-2">
                {React.createElement(getToolIcon(tool), { className: 'text-[#68c9bc]', size: 24 })}
            </div>
            <span className="font-bold text-sm dark:text-gray-200">{tool.name}</span>
        </div>
    );
};

// Nav Button Component
const NavButton = ({ active, onClick, icon: Icon, label }: any) => (
    <button onClick={onClick} className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl transition-all font-bold text-left ${active ? 'bg-[#68c9bc] text-white shadow-md transform scale-105' : 'hover:bg-white dark:hover:bg-gray-700 text-[#7f7a6d] dark:text-gray-400'}`}>
        <Icon size={20} className="shrink-0" /><span>{label}</span>
    </button>
);

// Mobile Nav Button Component（手機版沒有左側欄，用橫向捲動導覽列）
const MobileNavButton = ({ active, onClick, icon: Icon, label }: any) => (
    <button onClick={onClick} className={`shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-full font-bold text-sm transition-all ${active ? 'bg-[#68c9bc] text-white shadow-md' : 'bg-white dark:bg-[#2d3748] text-[#7f7a6d] dark:text-gray-300 shadow-sm'}`}>
        <Icon size={16} className="shrink-0" /><span>{label}</span>
    </button>
);

export default function MainApp() {
    const [currentUser, setCurrentUser] = useState<User | null>(null);
    const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
    const [darkMode, setDarkMode] = useState(false);
    const [selectedTool, setSelectedTool] = useState<Tool | null>(null);
    const [toolSearch, setToolSearch] = useState('');
    const [nowTick, setNowTick] = useState(() => Date.now());
    const [loading, setLoading] = useState(true);

    // Data
    const [categories, setCategories] = useState<Category[]>([]);
    const [tools, setTools] = useState<Tool[]>([]);
    const [allUsers, setAllUsers] = useState<User[]>([]);
    const [allGroups, setAllGroups] = useState<Group[]>([]);
    const [expandedCats, setExpandedCats] = useState<string[]>([]);
    const [categoryOrder, setCategoryOrder] = useState<string[]>([]);
    const [initialExpandDone, setInitialExpandDone] = useState(false);

    // Editing State
    const [isCatModalOpen, setIsCatModalOpen] = useState(false);
    const [isToolModalOpen, setIsToolModalOpen] = useState(false);
    const [isUserModalOpen, setIsUserModalOpen] = useState(false);
    const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);
    const [editingItem, setEditingItem] = useState<any>(null);
    // Password Change State
    const [isPwdModalOpen, setIsPwdModalOpen] = useState(false);
    const [pwdForm, setPwdForm] = useState({ old: '', new: '', confirm: '' });
    // Alert Dialog State
    const [alertState, setAlertState] = useState<{ isOpen: boolean; title: string; message: string; type: 'success' | 'error' | 'confirm'; onConfirm?: () => void }>({ isOpen: false, title: '', message: '', type: 'success' });

    // Forms
    const [catForm, setCatForm] = useState<Partial<Category>>({ name: '', description: '', allowedUsers: ['PUBLIC'], allowedGroups: [] });
    const [toolForm, setToolForm] = useState<Partial<Tool>>({ name: '', categoryId: '', type: 'code', code: '', url: '', allowedUsers: ['PUBLIC'], allowedGroups: [], enabled: true, icon: 'tool' });
    const [userForm, setUserForm] = useState<Partial<User>>({ username: '', password: '', role: 'user', enabled: true });
    const [groupForm, setGroupForm] = useState<Partial<Group>>({ name: '', description: '', memberIds: [] });
    const [toolFormErrors, setToolFormErrors] = useState<{ name?: string, categoryId?: string }>({});

    const sensors = useSensors(
        useSensor(PointerSensor, {
            activationConstraint: {
                distance: 8,
            },
        }),
        useSensor(KeyboardSensor, {
            coordinateGetter: sortableKeyboardCoordinates,
        })
    );

    const handleDragEnd = (event: DragEndEvent) => {
        const { active, over } = event;

        if (active.id !== over?.id) {
            const activeTool = tools.find(t => t.id === active.id);
            if (!activeTool) return;

            const categoryId = activeTool.categoryId;
            const categoryTools = tools.filter(t => t.categoryId === categoryId).sort((a, b) => (a.order || 0) - (b.order || 0));
            const oldIndex = categoryTools.findIndex((t) => t.id === active.id);
            const newIndex = categoryTools.findIndex((t) => t.id === over!.id);

            const newOrderTools = arrayMove(categoryTools, oldIndex, newIndex);

            setTools(prevTools => {
                const otherCategoryTools = prevTools.filter(t => t.categoryId !== categoryId);
                const updatedCategoryTools = newOrderTools.map((tool, index) => ({ ...tool, order: index }));
                return [...otherCategoryTools, ...updatedCategoryTools];
            });


            const updates = newOrderTools.map((tool, index) => {
                return updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'tools', tool.id), { order: index });
            });

            Promise.all(updates).catch(e => {
                console.error("Failed to update tool order", e);
                // Optionally, revert state change
            });
        }
    };

    const currentUserGroupIds = useMemo(() => {
        if (!currentUser || !allGroups) return [];
        return allGroups.filter(g => g.memberIds?.includes(currentUser.id)).map(g => g.id);
    }, [currentUser, allGroups]);

    const handleCategoryOrderChange = (newOrder: string[]) => {
        setCategoryOrder(newOrder);
        localStorage.setItem('categoryOrder', JSON.stringify(newOrder));
    };

    const sortedCategories = useMemo(() => {
        const baseOrder = categories.map(c => c.id);
        const currentOrder = categoryOrder.length > 0 ? categoryOrder : baseOrder;

        const categoryMap = new Map(categories.map(c => [c.id, c]));
        const ordered = currentOrder.flatMap(id => categoryMap.get(id) ? [categoryMap.get(id)!] : []);
        const unordered = categories.filter(c => !currentOrder.includes(c.id));

        return [...ordered, ...unordered];
    }, [categories, categoryOrder]);

    const moveCategory = (id: string, direction: 'up' | 'down') => {
        const currentOrder = sortedCategories.map(c => c.id);
        const index = currentOrder.indexOf(id);

        if (direction === 'up' && index > 0) {
            const newOrder = [...currentOrder];
            [newOrder[index - 1], newOrder[index]] = [newOrder[index], newOrder[index - 1]]; // Swap
            handleCategoryOrderChange(newOrder);
        }

        if (direction === 'down' && index < currentOrder.length - 1) {
            const newOrder = [...currentOrder];
            [newOrder[index + 1], newOrder[index]] = [newOrder[index], newOrder[index + 1]]; // Swap
            handleCategoryOrderChange(newOrder);
        }
    };

    // Init
    useEffect(() => {
        const session = localStorage.getItem('userSession');
        if (session) {
            try {
                const { user, timestamp } = JSON.parse(session);
                const isSessionValid = (Date.now() - timestamp) < 24 * 60 * 60 * 1000;
                if (isSessionValid && user) {
                    setCurrentUser(user);
                    setLoading(false);
                    return;
                } else {
                    localStorage.removeItem('userSession');
                }
            } catch (e) {
                console.error("Failed to parse session", e);
                localStorage.removeItem('userSession');
            }
        }

        const init = async () => {
            try {
                await signInAnonymously(auth);
                const usersRef = collection(db, 'artifacts', appId, 'public', 'data', 'users');
                const snap = await getDocs(usersRef);
                if (snap.empty) await addDoc(usersRef, { username: 'admin', password: 'admin', description: '超級管理員', role: 'admin', createdAt: serverTimestamp() });
            } catch (e) { console.error(e); }
            setLoading(false);
        };
        init();
    }, []);

    // Init theme and user preferences
    useEffect(() => {
        const savedTheme = localStorage.getItem('nook-theme');
        const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;

        if (savedTheme === 'dark') {
            setDarkMode(true);
        } else if (savedTheme === 'light') {
            setDarkMode(false);
        } else if (systemPrefersDark) {
            setDarkMode(true);
        }

        const savedOrder = localStorage.getItem('categoryOrder');
        if (savedOrder) {
            setCategoryOrder(JSON.parse(savedOrder));
        }
    }, []);

    // Listeners
    useEffect(() => {
        if (!currentUser) return;
        const sub = (c: string, set: any, o: string) => onSnapshot(query(collection(db, 'artifacts', appId, 'public', 'data', c), orderBy(o, o === 'createdAt' ? 'desc' : 'asc')), s => set(s.docs.map(d => ({ id: d.id, ...d.data() }))));
        const unsubCat = onSnapshot(query(collection(db, 'artifacts', appId, 'public', 'data', 'categories'), orderBy('createdAt', 'desc')), s => {
            const d = s.docs.map(doc => ({ id: doc.id, ...doc.data() } as Category));
            setCategories(d);
        });
        const u1 = onSnapshot(query(collection(db, 'artifacts', appId, 'public', 'data', 'tools')), s => {
            const fetchedTools = s.docs.map(d => ({ id: d.id, ...d.data() } as Tool));
            fetchedTools.sort((a, b) => (a.order || 0) - (b.order || 0));
            setTools(fetchedTools);
        });
        const u2 = sub('users', setAllUsers, 'username');
        const u3 = sub('groups', setAllGroups, 'name');
        return () => { unsubCat(); u1(); u2(); u3(); };
    }, [currentUser]);

    // 在線狀態心跳：定期更新自己使用者文件的 lastSeenAt，不更動登入或資料庫權限設定
    useEffect(() => {
        if (!currentUser) return;
        const userRef = doc(db, 'artifacts', appId, 'public', 'data', 'users', currentUser.id);
        const heartbeat = () => {
            updateDoc(userRef, { lastSeenAt: serverTimestamp() }).catch(e => console.error('Failed to update presence', e));
        };
        heartbeat();
        const timer = setInterval(heartbeat, PRESENCE_HEARTBEAT_MS);
        const onVisible = () => { if (document.visibilityState === 'visible') heartbeat(); };
        document.addEventListener('visibilitychange', onVisible);
        return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentUser?.id]);

    // 定期刷新時間，讓在線狀態能自動過期
    useEffect(() => {
        const timer = setInterval(() => setNowTick(Date.now()), 15_000);
        return () => clearInterval(timer);
    }, []);

    useEffect(() => {
        if (sortedCategories.length > 0 && !initialExpandDone) {
            const firstVisibleCategory = sortedCategories.find(canSee);
            if (firstVisibleCategory) {
                setExpandedCats([firstVisibleCategory.id]);
                setInitialExpandDone(true);
            }
        }
    }, [sortedCategories, initialExpandDone]);

    const handleUserEnabledToggle = async (user: User, enabled: boolean) => {
        try {
            const userRef = doc(db, 'artifacts', appId, 'public', 'data', 'users', user.id);
            await updateDoc(userRef, { enabled });
        } catch (e) {
            console.error("Failed to toggle user enabled state", e);
            setAlertState({ isOpen: true, title: '系統錯誤', message: '更新使用者狀態失敗', type: 'error' });
        }
    };

    const handleToolEnabledToggle = async (tool: Tool, enabled: boolean) => {
        try {
            const toolRef = doc(db, 'artifacts', appId, 'public', 'data', 'tools', tool.id);
            await updateDoc(toolRef, { enabled });
        } catch (e) {
            console.error("Failed to toggle tool enabled state", e);
            setAlertState({ isOpen: true, title: '系統錯誤', message: '更新工具狀態失敗', type: 'error' });
        }
    };

    const handleLogin = async (u: string, p: string, remember: boolean, err: any) => {
        setLoading(true);
        const q = query(collection(db, 'artifacts', appId, 'public', 'data', 'users'), where('username', '==', u), where('password', '==', p));
        const snap = await getDocs(q);
        if (!snap.empty) {
            const user = { id: snap.docs[0].id, ...snap.docs[0].data() } as User;
            if (user.enabled === false) {
                err("此帳號已被停用");
                setLoading(false);
                return;
            }

            localStorage.setItem('userSession', JSON.stringify({ user, timestamp: Date.now() }));
            if (remember) {
                localStorage.setItem('rememberedUser', JSON.stringify({ username: u, password: p }));
            } else {
                localStorage.removeItem('rememberedUser');
            }

            setCurrentUser(user);
            setActiveTab('dashboard');
        }
        else { err("帳號或密碼錯誤"); }
        setLoading(false);
    };

    const handleSave = async (colName: string, data: any, setModal: any, reset: any) => {
        const colRef = collection(db, 'artifacts', appId, 'public', 'data', colName);
        if (editingItem) await updateDoc(doc(colRef, editingItem.id), data);
        else await addDoc(colRef, { ...data, createdAt: serverTimestamp() });
        setModal(false); setEditingItem(null); reset();
    };

    const handleToolSave = () => {
        const errors: { name?: string; categoryId?: string } = {};
        const trimmedName = toolForm.name?.trim(); // Get trimmed name from form

        if (!trimmedName) {
            errors.name = '工具名稱為必填項目';
        }
        if (!toolForm.categoryId) {
            errors.categoryId = '請選擇分類';
        }

        if (Object.keys(errors).length > 0) {
            setToolFormErrors(errors);
            return;
        }
        setToolFormErrors({});

        const categoryTools = tools.filter(t => t.categoryId === toolForm.categoryId);
        const newToolOrder = editingItem ? toolForm.order : categoryTools.length;

        const finalFormState = { ...toolForm, name: trimmedName, order: newToolOrder };


        // Check for duplicates using the trimmed name
        let isDuplicate = false;
        if (editingItem) {
            // We are editing.
            // A duplicate exists if the name was changed to a name that already exists in the list,
            // excluding the item being edited itself.
                    if (editingItem.name !== finalFormState.name) {
                         isDuplicate = tools.some(tool => tool.id !== editingItem.id && tool.name === finalFormState.name);
                    }
                } else {
                    // We are creating.
                    // A duplicate exists if any tool in the list already has this name.
                    isDuplicate = tools.some(tool => tool.name === finalFormState.name);
                }
        if (isDuplicate) {
            setAlertState({ isOpen: true, title: '錯誤', message: '此工具名稱已經存在', type: 'error' });
            return;
        }

        handleSave('tools', finalFormState, setIsToolModalOpen, () => setToolForm({ name: '', categoryId: '', type: 'code', code: '', url: '', allowedUsers: ['PUBLIC'], allowedGroups: [], enabled: true, icon: 'tool' }));
    };

    const handleUserSave = () => {
        const trimmedUsername = userForm.username?.trim();
        
        // 檢查帳號是否為空
        if (!trimmedUsername) {
            setAlertState({ isOpen: true, title: '資料不完整', message: '「帳號」為必填欄位', type: 'error' });
            return;
        }

        // 檢查密碼長度 (必須大於 5 碼)
        if (!userForm.password || userForm.password.length <= 5) {
            setAlertState({ isOpen: true, title: '資料不完整', message: '密碼長度必須大於 5 碼', type: 'error' });
            return;
        }
    
        // 檢查帳號重複
        if (!editingItem) {
            const isDuplicate = allUsers.some(user => user.username === trimmedUsername);
            if (isDuplicate) {
                setAlertState({ isOpen: true, title: '錯誤', message: '此帳號已經存在', type: 'error' });
                return;
            }
        }
        else if (editingItem.username !== trimmedUsername) {
            const isDuplicate = allUsers.some(user => user.username === trimmedUsername);
            if (isDuplicate) {
                setAlertState({ isOpen: true, title: '錯誤', message: '此帳號已經存在', type: 'error' });
                return;
            }
        }
    
        handleSave('users', { ...userForm, username: trimmedUsername }, setIsUserModalOpen, () => setUserForm({ username: '', password: '', description: '', role: 'user', enabled: true }));
    };

    const handleGroupSave = () => {
        // 檢查群組名稱是否為空
        if (!groupForm.name?.trim()) {
            setAlertState({ isOpen: true, title: '資料不完整', message: '「群組名稱」為必填欄位', type: 'error' });
            return;
        }
    
        // 新增模式下，檢查名稱是否重複
        if (!editingItem) {
            const isDuplicate = allGroups.some(group => group.name === groupForm.name);
            if (isDuplicate) {
                setAlertState({ isOpen: true, title: '錯誤', message: '此群組名稱已經存在', type: 'error' });
                return;
            }
        }
        // 編輯模式下，如果名稱有變更，也需要檢查
        else if (editingItem.name !== groupForm.name) {
            const isDuplicate = allGroups.some(group => group.name === groupForm.name);
            if (isDuplicate) {
                setAlertState({ isOpen: true, title: '錯誤', message: '此群組名稱已經存在', type: 'error' });
                return;
            }
        }
    
        handleSave('groups', groupForm, setIsGroupModalOpen, () => setGroupForm({ name: '', description: '', memberIds: [] }));
    };

    const handleCategorySave = () => {
        const trimmedName = catForm.name?.trim();
    
        if (!trimmedName) {
            setAlertState({ isOpen: true, title: '資料不完整', message: '「類別名稱」為必填欄位', type: 'error' });
            return;
        }
    
        const finalFormState = { ...catForm, name: trimmedName };
    
        let isDuplicate = false;
        if (editingItem) {
            if (editingItem.name !== finalFormState.name) {
                isDuplicate = categories.some(cat => cat.id !== editingItem.id && cat.name === finalFormState.name);
            }
        } else {
            isDuplicate = categories.some(cat => cat.name === finalFormState.name);
        }
    
        if (isDuplicate) {
            setAlertState({ isOpen: true, title: '錯誤', message: '此類別名稱已經存在', type: 'error' });
            return;
        }
    
        handleSave('categories', finalFormState, setIsCatModalOpen, () => setCatForm({ name: '', description: '', allowedUsers: ['PUBLIC'], allowedGroups: [] }));
    };

    const handleDelete = (colName: string, id: string) => {
        setAlertState({
            isOpen: true,
            title: '確認刪除',
            message: '確定要刪除此項目嗎？此動作無法復原。',
            type: 'confirm',
            onConfirm: async () => {
                await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', colName, id));
                setAlertState(prev => ({ ...prev, isOpen: false }));
            }
        });
    };

    const canSee = (item: any) => {
        if (currentUser?.role === 'admin') return true;
        const u = item.allowedUsers || ['PUBLIC'];
        if (u.includes('PUBLIC') || u.includes(currentUser?.id)) return true;
        return item.allowedGroups?.some((gid: string) => currentUserGroupIds.includes(gid));
    };

    const isOnline = (user: User) => {
        if (currentUser && user.id === currentUser.id) return true;
        const ms = getLastSeenMs(user);
        return ms !== null && (nowTick - ms) <= PRESENCE_ONLINE_WINDOW_MS;
    };

    const onlineUsers = useMemo(
        () => allUsers.filter(u => isOnline(u)).sort((a, b) => (getLastSeenMs(b) || 0) - (getLastSeenMs(a) || 0)),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [allUsers, nowTick, currentUser?.id]
    );

    const offlineUsers = useMemo(
        () => allUsers.filter(u => !isOnline(u)).sort((a, b) => (getLastSeenMs(b) || 0) - (getLastSeenMs(a) || 0)),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [allUsers, nowTick, currentUser?.id]
    );

    const canViewOnlineUsers = currentUser?.role === 'admin' || currentUser?.role === 'powerUser';

    const normalizedToolSearch = toolSearch.trim().toLowerCase();
    const searchResults = useMemo(() => {
        if (!normalizedToolSearch) return [];
        return tools.filter(tool => {
            if (!canSee(tool) || (tool.enabled ?? true) === false) return false;
            const category = categories.find(c => c.id === tool.categoryId);
            if (category && !canSee(category)) return false;
            const iconLabel = TOOL_ICONS.find(i => i.key === tool.icon)?.label || '';
            const haystack = [tool.name, category?.name || '', category?.description || '', iconLabel].join(' ').toLowerCase();
            return normalizedToolSearch.split(/\s+/).every(keyword => haystack.includes(keyword));
        }).sort((a, b) => a.name.localeCompare(b.name, 'zh-TW'));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tools, categories, normalizedToolSearch, currentUser, currentUserGroupIds]);

    const handleLogout = async () => {
        if (currentUser) {
            try {
                await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'users', currentUser.id), { lastSeenAt: Timestamp.fromMillis(Date.now() - PRESENCE_ONLINE_WINDOW_MS - 1000) });
            } catch (e) { console.error('Failed to clear presence', e); }
        }
        setCurrentUser(null);
        localStorage.removeItem('userSession');
    };

    const toggleDarkMode = () => {
        const newMode = !darkMode;
        setDarkMode(newMode);
        localStorage.setItem('nook-theme', newMode ? 'dark' : 'light');
    };

    const handleChangePassword = async () => {
        try {
            if (!currentUser) return;
            if (pwdForm.old !== currentUser.password) return setAlertState({ isOpen: true, title: '驗證錯誤', message: '舊密碼不正確', type: 'error' });
            if (pwdForm.new !== pwdForm.confirm) return setAlertState({ isOpen: true, title: '驗證錯誤', message: '新密碼與確認密碼不符', type: 'error' });
            if (!pwdForm.new) return setAlertState({ isOpen: true, title: '驗證錯誤', message: '密碼不能為空', type: 'error' });
            setLoading(true);
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'users', currentUser.id), { password: pwdForm.new });
            setCurrentUser({ ...currentUser, password: pwdForm.new });
            setAlertState({ isOpen: true, title: '修改成功', message: '密碼修改成功', type: 'success' });
        } catch (e) {
            console.error(e); setAlertState({ isOpen: true, title: '系統錯誤', message: '修改失敗', type: 'error' });
        } finally {
            setPwdForm({ old: '', new: '', confirm: '' });
            setIsPwdModalOpen(false);
            setLoading(false);
        }
    };

    const handleToolClick = (tool: Tool) => {
        if ((tool.enabled ?? true) === false) {
            setAlertState({ isOpen: true, title: '無法使用', message: '此工具已停用，請聯繫管理員。', type: 'error' });
            return;
        }
        if (tool.type === 'url_new_tab') {
            if (tool.url) {
                window.open(tool.url, '_blank', 'noopener,noreferrer');
            }
        } else {
            setSelectedTool(tool);
        }
    };

    if (!currentUser) return <LayoutWrapper darkMode={darkMode} toggleDarkMode={toggleDarkMode}><LoginScreen onLogin={handleLogin} loading={loading} /></LayoutWrapper>;
    if (selectedTool) return <LayoutWrapper darkMode={darkMode} toggleDarkMode={toggleDarkMode}><ToolRenderer tool={selectedTool} onBack={() => setSelectedTool(null)} /></LayoutWrapper>;

    return (
        <LayoutWrapper darkMode={darkMode} toggleDarkMode={toggleDarkMode}>
            {/* Sidebar */}
            <div className="hidden md:flex w-64 flex-col p-4 gap-4 border-r border-[#e0ddc8] dark:border-gray-700 bg-[#f9faef]/80 dark:bg-[#1a202c]/80 backdrop-blur-md">
                <div className="flex items-center gap-3 px-2 mb-4">
                    <div className={`w-12 h-12 rounded-full flex items-center justify-center text-white font-bold text-xl ${currentUser.role === 'admin' ? 'bg-[#e8b15d]' : currentUser.role === 'powerUser' ? 'bg-blue-600' : 'bg-[#68c9bc]'}`}>
                        {currentUser.role === 'admin' ? '管理' : currentUser.role === 'powerUser' ? '高階' : '用戶'}
                    </div>
                    <div><div className="font-bold text-[#5e5a52] dark:text-white">{currentUser.username}</div><div className="text-xs text-gray-500 uppercase">{currentUser.role}</div></div>
                </div>
                <nav className="flex-1 min-h-0 overflow-y-auto custom-scrollbar space-y-2 pr-1">
                    <NavButton active={activeTab === 'dashboard'} onClick={() => setActiveTab('dashboard')} icon={Grid} label="App 商店" />
                    {canViewOnlineUsers && <NavButton active={activeTab === 'online-users'} onClick={() => setActiveTab('online-users')} icon={Users} label={`目前使用者 (${onlineUsers.length} 在線)`} />}
                    {(currentUser.role === 'admin' || currentUser.role === 'powerUser') && <>
                        <div className="text-xs font-bold text-gray-400 mt-6 mb-2 px-4 uppercase">後台管理</div>
                        <NavButton active={activeTab === 'admin-cats'} onClick={() => setActiveTab('admin-cats')} icon={Layout} label="類別管理" />
                        <NavButton active={activeTab === 'admin-tools'} onClick={() => setActiveTab('admin-tools')} icon={Code} label="工具上架" />
                        {currentUser.role === 'admin' &&
                            <>
                                <NavButton active={activeTab === 'admin-groups'} onClick={() => setActiveTab('admin-groups')} icon={Users} label="群組管理" />
                                <NavButton active={activeTab === 'admin-users'} onClick={() => setActiveTab('admin-users')} icon={UserIcon} label="人員名冊" />
                            </>
                        }
                    </>}
                </nav>
                <button onClick={() => setIsPwdModalOpen(true)} className="mt-auto flex items-center gap-3 p-3 rounded-2xl hover:bg-white dark:hover:bg-gray-700 text-[#7f7a6d] dark:text-gray-400 font-bold"><Key size={20} /> 變更密碼</button>
                <button onClick={handleLogout} className="flex items-center gap-3 p-3 rounded-2xl hover:bg-red-100 text-red-500 font-bold"><LogOut size={20} /> 登出</button>
            </div>

            {/* Main Content */}
            <div className="flex-1 flex flex-col h-full overflow-hidden p-4 md:p-8">
                {/* 手機版導覽列：左側欄在手機上隱藏，入口改放這裡橫向捲動 */}
                <div className="md:hidden flex gap-2 overflow-x-auto custom-scrollbar pb-3 mb-1 shrink-0">
                    <MobileNavButton active={activeTab === 'dashboard'} onClick={() => setActiveTab('dashboard')} icon={Grid} label="App 商店" />
                    {canViewOnlineUsers && <MobileNavButton active={activeTab === 'online-users'} onClick={() => setActiveTab('online-users')} icon={Users} label={`目前使用者 (${onlineUsers.length})`} />}
                    {(currentUser.role === 'admin' || currentUser.role === 'powerUser') && <>
                        <MobileNavButton active={activeTab === 'admin-cats'} onClick={() => setActiveTab('admin-cats')} icon={Layout} label="類別管理" />
                        <MobileNavButton active={activeTab === 'admin-tools'} onClick={() => setActiveTab('admin-tools')} icon={Code} label="工具上架" />
                    </>}
                    {currentUser.role === 'admin' && <>
                        <MobileNavButton active={activeTab === 'admin-groups'} onClick={() => setActiveTab('admin-groups')} icon={Users} label="群組管理" />
                        <MobileNavButton active={activeTab === 'admin-users'} onClick={() => setActiveTab('admin-users')} icon={UserIcon} label="人員名冊" />
                    </>}
                    <MobileNavButton active={false} onClick={() => setIsPwdModalOpen(true)} icon={Key} label="變更密碼" />
                    <MobileNavButton active={false} onClick={handleLogout} icon={LogOut} label="登出" />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                    <h1 className="text-2xl md:text-3xl font-bold text-[#5e5a52] dark:text-white">
                        {activeTab === 'dashboard' ? 'App Store' : activeTab === 'online-users' ? '目前使用者' : '管理後台'}
                    </h1>
                    {canViewOnlineUsers && (
                        <button onClick={() => setActiveTab('online-users')} className="flex items-center gap-2 bg-white dark:bg-[#2d3748] px-4 py-2 rounded-full shadow-sm font-bold text-sm text-[#5e5a52] dark:text-gray-200 hover:scale-105 transition">
                            <span className="w-2.5 h-2.5 rounded-full bg-green-500 animate-pulse" />
                            目前 {onlineUsers.length} 人在線
                        </button>
                    )}
                </div>

                {activeTab === 'dashboard' && (
                    <>
                    <div className="relative mb-4 shrink-0">
                        <Search size={20} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
                        <input
                            value={toolSearch}
                            onChange={e => setToolSearch(e.target.value)}
                            placeholder="搜尋工具（名稱、分類或關鍵字）"
                            className="w-full bg-white dark:bg-[#2d3748] rounded-full shadow-sm py-3 pl-12 pr-12 font-bold text-[#5e5a52] dark:text-gray-200 placeholder:text-gray-400 outline-none focus:ring-2 focus:ring-[#68c9bc]"
                        />
                        {toolSearch && (
                            <button onClick={() => setToolSearch('')} aria-label="清除搜尋" className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-full hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-400">
                                <X size={18} />
                            </button>
                        )}
                    </div>
                    {normalizedToolSearch ? (
                        <div className="overflow-y-auto custom-scrollbar pb-20">
                            <p className="text-sm font-bold text-gray-500 dark:text-gray-400 mb-3">搜尋「{toolSearch.trim()}」共 {searchResults.length} 個工具</p>
                            {searchResults.length === 0 ? (
                                <div className="bg-white/60 dark:bg-[#2d3748]/60 rounded-3xl p-8 text-center font-bold text-gray-500 dark:text-gray-400">找不到符合的工具，換個關鍵字試試</div>
                            ) : (
                                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                    {searchResults.map(tool => (
                                        <button key={tool.id} onClick={() => handleToolClick(tool)} className="bg-white dark:bg-[#1a202c] p-4 rounded-xl shadow cursor-pointer hover:scale-105 transition flex flex-col items-center">
                                            <div className="w-12 h-12 bg-green-50 rounded-lg flex items-center justify-center mb-2">
                                                {React.createElement(getToolIcon(tool), { className: 'text-[#68c9bc]', size: 24 })}
                                            </div>
                                            <span className="font-bold text-sm dark:text-gray-200">{tool.name}</span>
                                            <span className="text-xs text-gray-400 mt-1">{categories.find(c => c.id === tool.categoryId)?.name || '未分類'}</span>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    ) : (
                    <DndContext
                        sensors={sensors}
                        collisionDetection={closestCenter}
                        onDragEnd={handleDragEnd}
                    >
                        <div className="space-y-4 overflow-y-auto custom-scrollbar pb-20">
                            {sortedCategories.filter(canSee).map((cat, idx) => {
                                const visibleTools = tools.filter(t => t.categoryId === cat.id && canSee(t) && (t.enabled ?? true)).sort((a, b) => (a.order || 0) - (b.order || 0));
                                if (!visibleTools.length && currentUser.role !== 'admin') return null;
                                const isExp = expandedCats.includes(cat.id);
                                const toolIds = visibleTools.map(t => t.id);

                                return (
                                    <div key={cat.id} className="bg-white/60 dark:bg-[#2d3748]/60 rounded-3xl shadow-sm">
                                        <div onClick={() => setExpandedCats(p => p.includes(cat.id) ? p.filter(i => i !== cat.id) : [...p, cat.id])} className="p-4 flex justify-between items-center cursor-pointer">
                                            <div className="flex items-center gap-3"><Leaf size={18} className="text-[#68c9bc]" /> <span className="font-bold text-lg dark:text-white">{cat.name}</span></div>
                                            <div className="flex items-center gap-2">
                                                <button onClick={e => { e.stopPropagation(); moveCategory(cat.id, 'up') }} disabled={idx === 0} className="p-1.5 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-30 disabled:cursor-not-allowed">
                                                    <ArrowUp size={16} />
                                                </button>
                                                <button onClick={e => { e.stopPropagation(); moveCategory(cat.id, 'down') }} disabled={idx === sortedCategories.filter(canSee).length - 1} className="p-1.5 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-30 disabled:cursor-not-allowed">
                                                    <ArrowDown size={16} />
                                                </button>
                                                <div className="p-2 bg-gray-100 dark:bg-gray-700 rounded-full">{isExp ? <ChevronDown size={20} /> : <ChevronRight size={20} />}</div>
                                            </div>
                                        </div>
                                        {isExp && (
                                            <SortableContext
                                                items={toolIds}
                                            >
                                                <div className="p-4 pt-0 grid grid-cols-2 md:grid-cols-4 gap-4">
                                                    {visibleTools.map(t => (
                                                        <SortableToolItem key={t.id} id={t.id} tool={t} handleToolClick={handleToolClick} />
                                                    ))}
                                                </div>
                                            </SortableContext>
                                        )}
                                    </div>
                                )
                            })}
                        </div>
                    </DndContext>
                    )}
                    </>
                )}

                {/* 目前使用者 */}
                {activeTab === 'online-users' && canViewOnlineUsers && (
                    <div className="space-y-6 overflow-y-auto custom-scrollbar pb-20">
                        <section>
                            <h2 className="font-bold text-lg dark:text-white mb-3 flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-green-500 animate-pulse" /> 目前在線（{onlineUsers.length} 人）</h2>
                            {onlineUsers.length === 0 ? (
                                <div className="bg-white/60 dark:bg-[#2d3748]/60 rounded-3xl p-6 font-bold text-gray-500 dark:text-gray-400">目前沒有使用者在線</div>
                            ) : (
                                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                                    {onlineUsers.map(user => (
                                        <div key={user.id} className="bg-white dark:bg-[#2d3748] rounded-3xl shadow-sm p-4 flex items-center gap-3">
                                            <div className="relative shrink-0">
                                                <div className={`w-12 h-12 rounded-full flex items-center justify-center text-white font-bold ${user.role === 'admin' ? 'bg-[#e8b15d]' : user.role === 'powerUser' ? 'bg-blue-600' : 'bg-[#68c9bc]'}`}>{(user.description || user.username).slice(0, 1)}</div>
                                                <span className="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full bg-green-500 border-2 border-white dark:border-[#2d3748]" />
                                            </div>
                                            <div className="min-w-0">
                                                <div className="font-bold dark:text-white truncate">{user.description || user.username}{currentUser && user.id === currentUser.id ? '（我）' : ''}</div>
                                                <div className="text-xs text-gray-500 dark:text-gray-400 truncate">{user.username} · {roleLabel(user.role)}</div>
                                                <div className="text-xs text-green-600 font-bold">在線中 · 最後活動 {formatLastSeen(user, nowTick)}</div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </section>
                        <section>
                            <h2 className="font-bold text-lg dark:text-white mb-3">其他使用者（{offlineUsers.length} 人）</h2>
                            <div className="bg-white/60 dark:bg-[#2d3748]/60 rounded-3xl shadow-sm divide-y divide-gray-100 dark:divide-gray-700">
                                {offlineUsers.map(user => (
                                    <div key={user.id} className="p-4 flex items-center gap-3">
                                        <div className="relative shrink-0">
                                            <div className="w-10 h-10 rounded-full flex items-center justify-center text-white font-bold bg-gray-300 dark:bg-gray-600">{(user.description || user.username).slice(0, 1)}</div>
                                            <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-gray-300 border-2 border-white dark:border-[#2d3748]" />
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <div className="font-bold dark:text-white truncate">{user.description || user.username}</div>
                                            <div className="text-xs text-gray-500 dark:text-gray-400 truncate">{user.username} · {roleLabel(user.role)}{user.enabled === false ? ' · 已停用' : ''}</div>
                                        </div>
                                        <div className="text-xs text-gray-400 font-bold shrink-0">最後上線 {formatLastSeen(user, nowTick)}</div>
                                    </div>
                                ))}
                                {offlineUsers.length === 0 && <div className="p-6 font-bold text-gray-500 dark:text-gray-400">所有使用者都在線</div>}
                            </div>
                            <p className="text-xs text-gray-400 mt-3">在線判定：使用者開啟網站期間每 30 秒更新一次活動時間，90 秒內有活動視為在線；同一帳號在多台裝置登入時共用同一個狀態。</p>
                        </section>
                    </div>
                )}

                {/* Admin Views */}
                {activeTab === 'admin-users' && currentUser.role === 'admin' && (
                    <AdminSpreadsheet<User> title="人員帳號" icon={UserIcon} data={allUsers}
                        onAdd={() => { setEditingItem(null); setUserForm({ username: '', password: '', description: '', role: 'user', enabled: true }); setIsUserModalOpen(true); }}
                        onEdit={i => { setEditingItem(i); setUserForm(i); setIsUserModalOpen(true); }}
                        onDelete={id => handleDelete('users', id)}
                        columns={[
                            { label: '帳號', key: 'username' },
                            { label: '密碼', key: 'password' },
                            { label: '描述', key: 'description' },
                            { label: '角色', key: 'role' },
                            {
                                label: '最近上線',
                                key: 'lastSeenAt',
                                render: (_v, item) => isOnline(item)
                                    ? <span className="text-green-600 font-bold flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-green-500" />在線中</span>
                                    : <span className="text-gray-400">{formatLastSeen(item, nowTick)}</span>,
                                getValue: (_v, item) => isOnline(item) ? '在線中' : formatLastSeen(item, nowTick),
                            },
                            {
                                label: '啟用狀態',
                                key: 'enabled',
                                render: (enabled, item) => (
                                    <label className="switch">
                                        <input
                                            type="checkbox"
                                            checked={enabled ?? true}
                                            onChange={(e) => handleUserEnabledToggle(item, e.target.checked)}
                                        />
                                        <span className="slider round"></span>
                                    </label>
                                ),
                                getValue: (enabled) => (enabled ?? true) ? '是' : '否',
                            }
                            ]}
                        />
                )}

                {/* Admin: Categories */}
                {activeTab === 'admin-cats' && (currentUser.role === 'admin' || currentUser.role === 'powerUser') && (
                    <AdminSpreadsheet<Category>
                            title="類別資料庫"
                            icon={Layout}
                            data={categories}
                            onAdd={() => { setEditingItem(null); setCatForm({ name: '', description: '', allowedUsers: ['PUBLIC'], allowedGroups: [] }); setIsCatModalOpen(true); }}
                            onEdit={(item) => { setEditingItem(item); setCatForm(item); setIsCatModalOpen(true); }}
                            onDelete={(id) => handleDelete('categories', id)}
                            columns={[
                                { label: '類別名稱', key: 'name' },
                                { label: '描述', key: 'description' },
                                {
                                    label: '權限',
                                    key: 'allowedUsers',
                                    render: (u, item) => u?.includes('PUBLIC') ?
                                        <span className="text-green-600 font-bold bg-green-50 px-2 py-0.5 rounded">公開</span> :
                                        <div className="flex flex-col text-xs text-gray-500">
                                            <span>{item.allowedGroups?.length || 0} 群組</span>
                                            <span>{u?.length || 0} 個人</span>
                                        </div>,
                                    getValue: (u, item) => u?.includes('PUBLIC') ? '公開' : `${item.allowedGroups?.length || 0} 群組, ${u?.length || 0} 個人`,
                                },
                            ]}
                        />
                )}

                {/* Admin: Tools */}
                {activeTab === 'admin-tools' && (currentUser.role === 'admin' || currentUser.role === 'powerUser') && (
                    <AdminSpreadsheet<Tool>
                            title="程式碼倉庫"
                            icon={Code}
                            data={tools}
                            // 重置 Form 時記得把 type 設回 code
                            onAdd={() => {
                                setEditingItem(null);
                                setToolForm({ name: '', categoryId: categories[0]?.id || '', type: 'code', code: '', url: '', allowedUsers: ['PUBLIC'], allowedGroups: [], enabled: true, icon: 'tool' });
                                setIsToolModalOpen(true);
                                setToolFormErrors({});
                            }}
                            onEdit={(item) => {
                                setEditingItem(item);
                                setToolForm(item);
                                setIsToolModalOpen(true);
                                setToolFormErrors({});
                            }}
                            onDelete={(id) => handleDelete('tools', id)}
                            columns={[
                                { label: '工具名稱', key: 'name' },
                                {
                                    label: '圖示',
                                    key: 'icon',
                                    render: (icon) => {
                                        const found = TOOL_ICONS.find(i => i.key === icon);
                                        if (found) {
                                            const IconComp = found.icon;
                                            return <IconComp size={20} className="text-[#68c9bc]" />;
                                        }
                                        return <Globe size={20} className="text-[#68c9bc]" />;
                                    },
                                    getValue: (icon) => TOOL_ICONS.find(i => i.key === icon)?.label || '網頁',
                                },
                                {
                                    label: '類型',
                                    key: 'type',
                                    render: (t) => {
                                        switch (t) {
                                            case 'url':
                                                return <span className="bg-blue-100 text-blue-700 px-2 py-0.5 rounded text-xs font-bold flex w-fit items-center gap-1"><Globe size={12} /> 網頁鑲嵌</span>;
                                            case 'url_new_tab':
                                                return <span className="bg-purple-100 text-purple-700 px-2 py-0.5 rounded text-xs font-bold flex w-fit items-center gap-1"><Globe size={12} /> 新分頁開啟</span>;
                                            default:
                                                return <span className="bg-gray-100 text-gray-700 px-2 py-0.5 rounded text-xs font-bold flex w-fit items-center gap-1"><Code size={12} /> 自訂代碼</span>;
                                        }
                                    },
                                    getValue: (t) => {
                                        switch (t) {
                                            case 'url': return '網頁鑲嵌';
                                            case 'url_new_tab': return '新分頁開啟';
                                            default: return '自訂代碼';
                                        }
                                    }
                                },
                                {
                                    label: '分類', key: 'categoryId',
                                    render: (id) => categories.find(c => c.id === id)?.name || <span className="text-red-400">未分類</span>,
                                    getValue: (id) => categories.find(c => c.id === id)?.name || '未分類'
                                },
                                {
                                    label: '權限',
                                    key: 'allowedUsers',
                                    render: (u, item) => u?.includes('PUBLIC') ?
                                        <span className="text-green-600 font-bold">公開</span> :
                                        <div className="flex gap-1 text-xs">
                                            <span className="bg-purple-100 text-purple-700 px-1 rounded">{item.allowedGroups?.length || 0} 群組</span>
                                            <span className="bg-blue-100 text-blue-700 px-1 rounded">{u?.length || 0} 人</span>
                                        </div>,
                                    getValue: (u, item) => u?.includes('PUBLIC') ? '公開' : `${item.allowedGroups?.length || 0} 群組, ${u?.length || 0} 人`,
                                },
                                {
                                    label: '啟用狀態',
                                    key: 'enabled',
                                    render: (enabled, item) => (
                                        <label className="switch">
                                            <input
                                                type="checkbox"
                                                checked={enabled ?? true}
                                                onChange={(e) => handleToolEnabledToggle(item, e.target.checked)}
                                            />
                                            <span className="slider round"></span>
                                        </label>
                                    ),
                                    getValue: (enabled) => (enabled ?? true) ? '是' : '否',
                                },
                            ]}
                        />
                )}

                {/* Admin: Groups */}
                {activeTab === 'admin-groups' && currentUser.role === 'admin' && (
                    <AdminSpreadsheet<Group>
                            title="群組管理"
                            icon={Users}
                            data={allGroups}
                            onAdd={() => { setEditingItem(null); setGroupForm({ name: '', description: '', memberIds: [] }); setIsGroupModalOpen(true); }}
                            onEdit={(item) => { setEditingItem(item); setGroupForm(item); setIsGroupModalOpen(true); }}
                            onDelete={(id) => handleDelete('groups', id)}
                            columns={[
                                { label: '群組名稱', key: 'name' },
                                { label: '描述', key: 'description' },
                                {
                                    label: '人數', key: 'memberIds',
                                    render: (ids) => <span className="font-bold text-purple-600">{ids?.length || 0} 人</span>,
                                    getValue: (ids) => `${ids?.length || 0} 人`
                                },
                                {
                                    label: '成員預覽',
                                    key: 'memberIds',
                                    render: (ids) => {
                                        const members = ids?.map((uid: string) => allUsers.find(u => u.id === uid)).filter(Boolean) as User[];
                                        return (
                                            <div className="text-xs text-gray-400 truncate max-w-[200px] inline-block">
                                                {members.map((member, index) => (
                                                    <span key={member.id} title={member.username}>
                                                        {member.description || member.username}
                                                        {index < members.length - 1 && ', '}
                                                    </span>
                                                ))}
                                            </div>
                                        );
                                    },
                                    getValue: (ids) => ids?.map((uid: string) => allUsers.find(u => u.id === uid)?.description || '').filter(Boolean) || [],
                                    filterType: 'any',
                                },
                            ]}
                        />
                )}
            </div>

            {/* Modals - Example User Modal */}
            <Modal isOpen={isUserModalOpen} onClose={() => setIsUserModalOpen(false)} title={editingItem ? "編輯" : "新增"}>
                <div className="space-y-4">
                    <div><label className="text-sm font-bold">帳號</label><input value={userForm.username} onChange={e => setUserForm({ ...userForm, username: e.target.value })} className="input-field" /></div>
                    <div><label className="text-sm font-bold">密碼</label><input value={userForm.password} onChange={e => setUserForm({ ...userForm, password: e.target.value })} className="input-field" /></div>
                    <div><label className="text-sm font-bold">描述</label><textarea value={userForm.description} onChange={e => setUserForm({ ...userForm, description: e.target.value })} className="input-field h-24" /></div>
                    <div><label className="text-sm font-bold">角色</label><select value={userForm.role} onChange={e => setUserForm({ ...userForm, role: e.target.value as Role })} className="input-field"><option value="user">User</option><option value="powerUser">Power User</option><option value="admin">Admin</option></select></div>
                    <div className="flex items-center gap-4">
                        <label className="text-sm font-bold">啟用帳號</label>
                        <label className="switch">
                            <input
                                type="checkbox"
                                checked={userForm.enabled ?? true}
                                onChange={e => setUserForm({ ...userForm, enabled: e.target.checked })}
                            />
                            <span className="slider round"></span>
                        </label>
                    </div>
                    <button onClick={handleUserSave} className="action-btn">儲存</button>
                </div>
            </Modal>

            {/* Modal: Change Password */}
            <Modal isOpen={isPwdModalOpen} onClose={() => setIsPwdModalOpen(false)} title="變更密碼">
                <div className="space-y-4">
                    <div><label className="text-sm font-bold block mb-1">舊密碼</label><input type="password" value={pwdForm.old} onChange={e => setPwdForm({ ...pwdForm, old: e.target.value })} className="input-field" /></div>
                    <div><label className="text-sm font-bold block mb-1">新密碼</label><input type="password" value={pwdForm.new} onChange={e => setPwdForm({ ...pwdForm, new: e.target.value })} className="input-field" /></div>
                    <div><label className="text-sm font-bold block mb-1">確認新密碼</label><input type="password" value={pwdForm.confirm} onChange={e => setPwdForm({ ...pwdForm, confirm: e.target.value })} className="input-field" /></div>
                    <button onClick={handleChangePassword} className="action-btn"><Save className="inline mr-2" size={18} /> 確認修改</button>
                </div>
            </Modal>

            {/* Modal: Category */}
            <Modal isOpen={isCatModalOpen} onClose={() => setIsCatModalOpen(false)} title={editingItem ? "編輯類別" : "新增類別"}>
                <div className="space-y-4">
                    <div><label className="text-sm font-bold block mb-1">類別名稱</label><input value={catForm.name} onChange={e => setCatForm({ ...catForm, name: e.target.value })} className="input-field" /></div>
                    <div><label className="text-sm font-bold block mb-1">描述</label><textarea value={catForm.description} onChange={e => setCatForm({ ...catForm, description: e.target.value })} className="input-field h-24" /></div>
                    <PermissionSelector
                        users={allUsers} groups={allGroups}
                        selectedUsers={catForm.allowedUsers || []} selectedGroups={catForm.allowedGroups || []}
                        onUserChange={ids => setCatForm(prev => ({ ...prev, allowedUsers: ids }))}
                        onGroupChange={ids => setCatForm(prev => ({ ...prev, allowedGroups: ids }))}
                    />
                    <button onClick={handleCategorySave} className="action-btn"><Save className="inline mr-2" size={18} /> 儲存</button>
                </div>
            </Modal>

            {/* Modal: Tool */}
            <Modal isOpen={isToolModalOpen} onClose={() => setIsToolModalOpen(false)} title={editingItem ? "編輯工具" : "上架工具"}>
                <div className="space-y-4">
                    {/* 工具名稱 */}
                    <div>
                        <label className="text-sm font-bold block mb-1">工具名稱*</label>
                        <input value={toolForm.name} onChange={e => setToolForm({ ...toolForm, name: e.target.value })} className="input-field" placeholder="例如：匯率計算機" />
                        {toolFormErrors.name && <p className="text-red-500 text-xs mt-1">{toolFormErrors.name}</p>}
                    </div>

                    {/* 分類選擇 */}
                    <div>
                        <label className="text-sm font-bold block mb-1">分類*</label>
                        <select value={toolForm.categoryId} onChange={e => setToolForm({ ...toolForm, categoryId: e.target.value })} className="input-field">
                            <option value="">請選擇分類</option>
                            {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                        {toolFormErrors.categoryId && <p className="text-red-500 text-xs mt-1">{toolFormErrors.categoryId}</p>}
                    </div>

                    {/* 權限設定 */}
                    <PermissionSelector
                        users={allUsers} groups={allGroups}
                        selectedUsers={toolForm.allowedUsers || []} selectedGroups={toolForm.allowedGroups || []}
                        onUserChange={ids => setToolForm(prev => ({ ...prev, allowedUsers: ids }))}
                        onGroupChange={ids => setToolForm(prev => ({ ...prev, allowedGroups: ids }))}
                    />

                    {/* 圖示選擇 */}
                    <div>
                        <label className="text-sm font-bold block mb-2">工具圖示</label>
                        <div className="grid grid-cols-5 gap-2">
                            {TOOL_ICONS.map(({ key, label, icon: IconComp }) => (
                                <div
                                    key={key}
                                    onClick={() => setToolForm({ ...toolForm, icon: key })}
                                    className={`flex flex-col items-center gap-1 p-2 rounded-xl cursor-pointer border-2 transition-all ${toolForm.icon === key ? 'border-[#68c9bc] bg-[#68c9bc]/10' : 'border-gray-200 dark:border-gray-600 hover:border-gray-300'}`}
                                >
                                    <IconComp size={22} className={toolForm.icon === key ? 'text-[#68c9bc]' : 'text-gray-500 dark:text-gray-400'} />
                                    <span className={`text-[10px] font-bold ${toolForm.icon === key ? 'text-[#68c9bc]' : 'text-gray-500 dark:text-gray-400'}`}>{label}</span>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* --- 新增：工具類型切換 --- */}
                    <div className="p-3 bg-gray-50 dark:bg-gray-700/50 rounded-xl border border-gray-200 dark:border-gray-600">
                        <label className="text-sm font-bold block mb-2 text-gray-500">工具來源類型</label>
                        <div className="flex gap-4">
                            <label className="flex items-center gap-2 cursor-pointer">
                                <input
                                    type="radio"
                                    name="toolType"
                                    checked={toolForm.type === 'code'}
                                    onChange={() => setToolForm({ ...toolForm, type: 'code' })}
                                    className="w-4 h-4 text-[#68c9bc] focus:ring-[#68c9bc]"
                                />
                                <span className="font-bold flex items-center gap-1"><Code size={16} /> HTML/JS 代碼</span>
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer">
                                <input
                                    type="radio"
                                    name="toolType"
                                    checked={toolForm.type === 'url'}
                                    onChange={() => setToolForm({ ...toolForm, type: 'url' })}
                                    className="w-4 h-4 text-[#68c9bc] focus:ring-[#68c9bc]"
                                />
                                <span className="font-bold flex items-center gap-1"><Globe size={16} /> 網頁鑲嵌</span>
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer">
                                <input
                                    type="radio"
                                    name="toolType"
                                    checked={toolForm.type === 'url_new_tab'}
                                    onChange={() => setToolForm({ ...toolForm, type: 'url_new_tab' })}
                                    className="w-4 h-4 text-[#68c9bc] focus:ring-[#68c9bc]"
                                />
                                <span className="font-bold flex items-center gap-1"><Globe size={16} /> 新分頁</span>
                            </label>
                        </div>
                    </div>

                    {/* 根據類型顯示對應輸入框 */}
                    {toolForm.type === 'url' || toolForm.type === 'url_new_tab' ? (
                        <div className="animate-in fade-in slide-in-from-top-2">
                            <label className="text-sm font-bold block mb-1">目標網址 (URL)</label>
                            <input
                                type="url"
                                value={toolForm.url || ''}
                                onChange={e => setToolForm({ ...toolForm, url: e.target.value })}
                                className="input-field"
                                placeholder="https://example.com/my-tool"
                            />
                            {toolForm.type === 'url' && <p className="text-xs text-gray-400 mt-1">請確保該網站允許被 Iframe 嵌入 (無 X-Frame-Options 限制)。</p>}
                            {toolForm.type === 'url_new_tab' && <p className="text-xs text-gray-400 mt-1">點擊工具將會直接開啟一個新的分頁前往此URL。</p>}
                        </div>
                    ) : (
                        <div className="animate-in fade-in slide-in-from-top-2">
                            <label className="text-sm font-bold block mb-1">程式碼 (HTML/JS)</label>
                            <textarea
                                value={toolForm.code || ''}
                                onChange={e => setToolForm({ ...toolForm, code: e.target.value })}
                                className="input-field h-40 font-mono text-xs"
                                placeholder={'<style>body { color: red; }</style>\n<h1>Hello World</h1>'}
                            />
                        </div>
                    )}

                    {/* 啟用狀態 */}
                    <div className="flex items-center gap-4">
                        <label className="text-sm font-bold">啟用工具</label>
                        <label className="switch">
                            <input
                                type="checkbox"
                                checked={toolForm.enabled ?? true}
                                onChange={e => setToolForm({ ...toolForm, enabled: e.target.checked })}
                            />
                            <span className="slider round"></span>
                        </label>
                    </div>

                    <button onClick={handleToolSave} className="action-btn">
                        <Save className="inline mr-2" size={18} /> {editingItem ? '儲存變更' : '上架工具'}
                    </button>
                </div>
            </Modal>

            {/* Modal: Group */}
            <Modal isOpen={isGroupModalOpen} onClose={() => setIsGroupModalOpen(false)} title={editingItem ? "編輯群組" : "新增群組"}>
                <div className="space-y-4">
                    <div><label className="text-sm font-bold block mb-1">群組名稱</label><input value={groupForm.name} onChange={e => setGroupForm({ ...groupForm, name: e.target.value })} className="input-field" placeholder="例如：行銷部" /></div>
                    <div><label className="text-sm font-bold block mb-1">描述</label><textarea value={groupForm.description} onChange={e => setGroupForm({ ...groupForm, description: e.target.value })} className="input-field h-24" /></div>
                    <MemberSelector users={allUsers} selectedIds={groupForm.memberIds || []} onChange={ids => setGroupForm({ ...groupForm, memberIds: ids })} />
                    <button onClick={handleGroupSave} className="action-btn"><Save className="inline mr-2" size={18} /> 儲存</button>
                </div>
            </Modal>

            {/* Alert Dialog */}
            <Modal isOpen={alertState.isOpen} onClose={() => setAlertState(prev => ({ ...prev, isOpen: false }))} title={alertState.title}>
                <div className="flex flex-col items-center gap-4 p-4">
                    {alertState.type === 'error' && <div className="w-16 h-16 bg-red-100 text-red-500 rounded-full flex items-center justify-center"><AlertCircle size={32} /></div>}
                    {alertState.type === 'success' && <div className="w-16 h-16 bg-green-100 text-green-500 rounded-full flex items-center justify-center"><CheckCircle size={32} /></div>}
                    {alertState.type === 'confirm' && <div className="w-16 h-16 bg-yellow-100 text-yellow-600 rounded-full flex items-center justify-center"><AlertCircle size={32} /></div>}

                    <p className="text-center text-gray-600 dark:text-gray-300 font-medium">{alertState.message}</p>

                    <div className="flex gap-3 mt-2 w-full justify-center">
                        {alertState.type === 'confirm' ? (
                            <>
                                <button onClick={() => setAlertState(prev => ({ ...prev, isOpen: false }))} className="px-5 py-2.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-600 font-bold transition">取消</button>
                                <button onClick={() => alertState.onConfirm && alertState.onConfirm()} className="px-5 py-2.5 rounded-xl bg-red-500 hover:bg-red-600 text-white font-bold transition shadow-lg shadow-red-200">確認刪除</button>
                            </>
                        ) : (
                            <button onClick={() => setAlertState(prev => ({ ...prev, isOpen: false }))} className="px-8 py-2.5 rounded-xl bg-[#68c9bc] hover:bg-[#5ab8ac] text-white font-bold transition shadow-lg shadow-teal-100">確定</button>
                        )}
                    </div>
                </div>
            </Modal>

        </LayoutWrapper>
    );
}