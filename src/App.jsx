import { useState, useEffect, useMemo, useCallback, useRef, Suspense, lazy } from 'react';
import './App.css';
import HubView from './components/HubView';
import TransactionDrawer from './components/TransactionDrawer';
import ErrorBoundary from './components/ErrorBoundary';

const ImportHubView = lazy(() => import('./components/ImportHubView'));
import { auth } from './config/firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { login, register, logout, getAllUsers, toggleUserStatus, updateUsername, changePasswordWithCurrent, sendPasswordReset } from './services/authService';
import { addTransaction, addTransactionsBatch, deleteTransaction, updateTransaction, deleteTransactionsByIds, setTransactionsWithIds } from './services/transactionService';
import { saveImportBatch, markImportBatchUndone } from './services/importBatchService';
import { savePurchaseInvoice } from './services/purchaseInvoiceService';
import { getUserBudgets, saveUserBudgets } from './services/budgetService';
import { getUserCategories, saveUserCategories } from './services/categoriesService';
import { getCreditCards, addCreditCard, deleteCreditCard } from './services/creditCardService';
import { getCachedInsight, saveInsightToCache } from './services/insightService';
import { getUserProjects, createProject, deleteProject, updateProject, removeCollaborator, leaveProject, getProjectRole } from './services/projectService';
import { getProjectTasks, addTask, updateTask, deleteTask, appendTaskComment } from './services/taskService';
import { createInvite, getInvitesByEmail, acceptInvite, rejectInvite } from './services/inviteService';
import { getNotifications, markNotificationRead } from './services/notificationService';
import { syncRecurrences, clearRecurringRootsCache, deleteRecurrenceOccurrence, deleteRecurrenceSeries, endRecurrenceSeries } from './services/recurrenceService';
import { buildInstallmentGroup, getFollowingInstallments, MAX_INSTALLMENTS } from './utils/installments.js';
import { DEFAULT_EXPENSE_CATS, DEFAULT_INCOME_CATS } from './constants/categories';
import { mergeCategoryNames, getClassificationsByName, createCategoryItem, buildTransactionCategoryFields, resolveCategoryForTransaction } from './utils/categoryModel';
import { EMPTY_BUDGETS, setBudgetLimit, getBudgetLimitByName } from './utils/budgetModel';
import { formatMoney, parseMoneyInput } from './utils/money';
import { buildCsv } from './utils/csvExport';
import { getAuthErrorMessage } from './utils/authErrors';
import EmailVerificationNotice from './components/EmailVerificationNotice';
import { getCategoryBudgetInfo, getCardInvoiceStats, getTransactionCategoryLabel } from './utils/financeCalculations';
import { computeParcelaValue, computeParcelasPagas, resolveEditedPaidAmount } from './utils/taskCalculations';
import { usePermissions } from './hooks/usePermissions';
import { useFinanceDerived } from './hooks/useFinanceDerived';
import LoadingView from './views/LoadingView';
import AuthView from './views/AuthView';
import AdminApp from './views/AdminApp';
import UserSettingsView from './views/UserSettingsView';
import ProjectSettingsView from './views/ProjectSettingsView';
import BudgetsView from './views/BudgetsView';
import ChatAssistant from './components/ChatAssistant';
import BudgetModal from './components/modals/BudgetModal';
import ProjectModal from './components/modals/ProjectModal';
import DeleteProjectModal from './components/modals/DeleteProjectModal';
import ChoiceModal from './components/modals/ChoiceModal';
import { buildDeleteChoices, previousMonth } from './utils/deleteChoices.js';
import TaskModal from './components/modals/TaskModal';
import PaymentModal from './components/modals/PaymentModal';
import { useChatAssistant } from './hooks/useChatAssistant';
import MainShell from './views/MainShell';
import TasksView from './views/TasksView';
import FinancialCalendarView from './views/FinancialCalendarView';
import SubscriptionsView from './views/SubscriptionsView';
import ActivityFeedView from './views/ActivityFeedView';
import SavingsSimulatorView from './views/SavingsSimulatorView';
import FamilyModeView from './views/FamilyModeView';
import CashFlowForecastView from './views/CashFlowForecastView';
import PeriodComparisonView from './views/PeriodComparisonView';
import FinancialLeaksView from './views/FinancialLeaksView';
import TransactionListView from './views/TransactionListView';
import CategoriesView from './views/CategoriesView';
import AnalysisExtras from './components/AnalysisExtras';
import Notices from './components/ui/Notices';
import { useHashRoute } from './router/useHashRoute.js';
import { resolveRoute, findRoute, isVisible } from './router/routes.js';
import { getCapabilities } from './utils/permissions.js';
import { THEME_KEY, normalizeThemePref, resolveTheme, applyTheme } from './utils/theme.js';
import { notify, notifyError } from './utils/notify.js';
import { shouldResetSession, resetSession } from './utils/sessionReset.js';
import { passwordChangeError, MIN_NEW_PASSWORD, canSubmitPasswordChange } from './utils/passwordChange.js';
import { createSubmitLock } from './utils/submitLock.js';
import { logActivity, ACTIVITY_TYPES, canLogActivity } from './utils/activityLog.js';
import { DEFAULT_FAMILY_CONFIG } from './constants/projectTypes.js';
import {
  getScopeKey,
  getScopeCache,
  addTransactionsToCache,
  updateTransactionInCache,
  removeTransactionsFromCache,
  invalidateScopeCache,
} from './utils/dataCache.js';
import { loadTransactionsForScope, loadTransactionsForImportWindow } from './utils/transactionLoader.js';

const FirestoreUsageDebugPanel = import.meta.env.DEV
  ? lazy(() => import('./components/dev/FirestoreUsageDebugPanel.jsx'))
  : null;

function App() {
  // --------- STATE: THEME ---------
  const [themePref, setThemePref] = useState(() => normalizeThemePref(localStorage.getItem(THEME_KEY)));
  const [systemDark, setSystemDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  const theme = resolveTheme(themePref, systemDark);
  // chartTheme (below) reads CSS variables, so the attribute must be applied before it is computed.
  applyTheme(theme);

  // --------- STATE: AUTH ---------
  const [users, setUsers] = useState([]); // Will be populated for admins
  const [editingUserId, setEditingUserId] = useState(null);
  const [editingValue, setEditingValue] = useState('');
  const [resetSentId, setResetSentId] = useState(null); // uid com feedback inline
  const [adminOwnPassInput, setAdminOwnPassInput] = useState('');
  const [adminOwnCurrentInput, setAdminOwnCurrentInput] = useState('');
  const [adminOwnConfirmInput, setAdminOwnConfirmInput] = useState('');
  const [adminOwnPassVisible, setAdminOwnPassVisible] = useState(false);
  const [adminOwnPassMsg, setAdminOwnPassMsg] = useState('');
  const [currentUser, setCurrentUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [authMode, setAuthMode] = useState('login');
  const [authFullName, setAuthFullName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authUsername, setAuthUsername] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authConfirmPassword, setAuthConfirmPassword] = useState('');
  const [authError, setAuthError] = useState('');

  // --------- STATE: TRANSACTIONS & FORM ---------
  const [transactions, setTransactions] = useState([]);
  const [dataLoading, setDataLoading] = useState(false);
  // Scope (user:project) whose transactions finished loading; recurrences only run after that.
  const [loadedScopeKey, setLoadedScopeKey] = useState(null);
  
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [type, setType] = useState('expense');
  const [category, setCategory] = useState('');
  const [isRecurring, setIsRecurring] = useState(false);
  const [isInstallment, setIsInstallment] = useState(false);
  const [installmentTotal, setInstallmentTotal] = useState('2');
  const [installmentCurrent, setInstallmentCurrent] = useState('1');
  const [editingTransactionId, setEditingTransactionId] = useState(null);
  const [transactionDate, setTransactionDate] = useState(() => {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  });

  // --------- STATE: CUSTOM CATEGORIES ---------
  const [customCategories, setCustomCategories] = useState({ expense: [], income: [], classifications: {}, classificationsById: {} });
  const [newCatName, setNewCatName]  = useState('');
  const [newCatType, setNewCatType]  = useState('expense');
  const [newCatClassification, setNewCatClassification] = useState('wants');
  const [catSaving, setCatSaving]    = useState(false);

  const expenseCategories = mergeCategoryNames(DEFAULT_EXPENSE_CATS, customCategories.expense);
  const incomeCategories  = mergeCategoryNames(DEFAULT_INCOME_CATS, customCategories.income);
  const classificationsByName = useMemo(
    () => getClassificationsByName(customCategories),
    [customCategories]
  );

  const chartTheme = useMemo(() => {
    const root = document.documentElement;
    const get = (name) => getComputedStyle(root).getPropertyValue(name).trim();
    return {
      balance: get('--chart-balance'),
      income: get('--chart-income'),
      expense: get('--chart-expense'),
      tooltipBg: get('--surface-elevated'),
      tooltipBorder: get('--line'),
      grid: get('--chart-grid'),
      labelLine: get('--chart-grid'),
      palette: [
        get('--chart-1'),
        get('--chart-2'),
        get('--chart-3'),
        get('--chart-4'),
        get('--chart-5'),
      ],
    };
  }, [theme]);

  const chartTooltipStyle = {
    backgroundColor: chartTheme.tooltipBg,
    border: `1px solid ${chartTheme.tooltipBorder}`,
    borderRadius: 8,
    fontSize: 12,
  };

  // --------- STATE: BUDGETS & GOALS ---------
  const [budgets, setBudgets] = useState({ ...EMPTY_BUDGETS });
  const [activeBudgetCat, setActiveBudgetCat] = useState('');
  const [budgetInputValue, setBudgetInputValue] = useState('');

  // --------- STATE: CREDIT CARDS ---------
  const [creditCards, setCreditCards] = useState([]);
  const [newCardName, setNewCardName] = useState('');
  const [newCardLimit, setNewCardLimit] = useState('');
  const [newCardClosingDay, setNewCardClosingDay] = useState(5);
  const [newCardDueDay, setNewCardDueDay] = useState(10);
  const [cardSavingActive, setCardSavingActive] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('avulsa'); // 'avulsa' or 'card'
  const [selectedCardId, setSelectedCardId] = useState('');

  // --------- NAVIGATION: hash route + one layer (see router/useHashRoute.js) ---------
  const { path, period, layer, openLayer, closeLayer, navigate, goBack } = useHashRoute();
  const selectedMonth = period?.month ?? new Date().getMonth() + 1;
  const selectedYear = period?.year ?? new Date().getFullYear();
  const [formError, setFormError] = useState('');
  const [txSaving, setTxSaving] = useState(false);
  const lockRef = useRef(null);
  lockRef.current ??= createSubmitLock();
  // Second click or Enter while saving is ignored; preventDefault must happen even then.
  const once = (key, task) => (...args) => {
    args[0]?.preventDefault?.();
    const id = typeof key === 'function' ? key(...args) : key;
    return lockRef.current(id, () => task(...args));
  };
  const [projectsReady, setProjectsReady] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [slowLoad, setSlowLoad] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // --------- STATE: PROJECTS / TABS ---------
  const [projects, setProjects] = useState([]);
  const [activeProjectId, setActiveProjectId] = useState(null); // null = Geral
  const [showProjectModal, setShowProjectModal] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectType, setNewProjectType] = useState('default');
  const [projectTypeInput, setProjectTypeInput] = useState('default');
  const [familyConfigInput, setFamilyConfigInput] = useState({ ...DEFAULT_FAMILY_CONFIG });
  const [projectToDelete, setProjectToDelete] = useState(null); // { id, name } or null
  const [renameProjectValue, setRenameProjectValue] = useState('');
  const [projectSettingsId, setProjectSettingsId] = useState(null);
  const [choiceRequest, setChoiceRequest] = useState(null); // { title, message, options } for ChoiceModal
  const choiceResolverRef = useRef(null);
  // Opens the app's own modal and resolves with the chosen option id (or null when cancelled).
  const askChoice = (request) => new Promise((resolve) => {
    choiceResolverRef.current = resolve;
    setChoiceRequest(request);
  });
  const resolveChoice = (value) => {
    choiceResolverRef.current?.(value);
    choiceResolverRef.current = null;
    setChoiceRequest(null);
  };

  // --------- STATE: TASKS (Tarefas pendentes por projeto) ---------
  const [tasks, setTasks] = useState([]);
  const [tasksLoading, setTasksLoading] = useState(false);
  const [taskEditId, setTaskEditId] = useState(null); // null = nova tarefa
  const [taskTitleInput, setTaskTitleInput] = useState('');
  const [taskTypeInput, setTaskTypeInput] = useState('tarefa'); // 'tarefa' | 'despesa'
  const [taskMetaValueInput, setTaskMetaValueInput] = useState(''); // valor meta (string para input)
  const [taskParcelasInput, setTaskParcelasInput] = useState(''); // número de parcelas
  const [taskParcelaValueInput, setTaskParcelaValueInput] = useState(''); // valor da parcela (string)
  const [taskParcelasPaidInput, setTaskParcelasPaidInput] = useState(''); // parcelas já pagas (string numérica)
  const [taskSaving, setTaskSaving] = useState(false);
  const [taskCommentInput, setTaskCommentInput] = useState('');
  const [taskCommentSaving, setTaskCommentSaving] = useState(false);
  const [taskToPay, setTaskToPay] = useState(null);
  const [paymentAmountInput, setPaymentAmountInput] = useState('');
  const [paymentMode, setPaymentMode] = useState('valor'); // 'valor' | 'parcelas'
  const [paymentParcelasInput, setPaymentParcelasInput] = useState(''); // número de parcelas a abater
  const [paymentSaving, setPaymentSaving] = useState(false);
  const [tasksTab, setTasksTab] = useState('pendentes'); // 'pendentes' | 'concluidas'
  const [tasksSort, setTasksSort] = useState('updatedAt'); // 'updatedAt' | 'createdAt' | 'title' | 'metaValue'

  // Notifications & invites
  const [notifications, setNotifications] = useState([]);
  const [invites, setInvites] = useState([]);
  const [inviteEmailInput, setInviteEmailInput] = useState('');
  const [inviteRoleInput, setInviteRoleInput] = useState('view');
  const [inviteSending, setInviteSending] = useState(false);

  // --------- EFFECTS ---------
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e) => setSystemDark(e.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);
  useEffect(() => { localStorage.setItem(THEME_KEY, themePref); }, [themePref]);
  const toggleTheme = () => setThemePref(theme === 'dark' ? 'light' : 'dark');

  // Firebase Auth Observer
  const sessionUidRef = useRef(null);
  const authInFlightRef = useRef(false);
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      // Logout or account swap: reload so nothing from the previous user stays in this tab.
      if (shouldResetSession(sessionUidRef.current, user?.uid ?? null, authInFlightRef.current)) {
        sessionUidRef.current = null;
        setAuthLoading(true);
        setCurrentUser(null);
        resetSession();
        return;
      }
      sessionUidRef.current = user?.uid ?? null;
      if (user) {
        // Here we could re-fetch full custom data if needed, or rely on login payload.
        // For simplicity, we just set true unless they log in via the full service first.
        // But doing a quick doc fetch is safer to get role
        import('firebase/firestore').then(({ getDoc, doc }) => {
           import('./config/firebase').then(({ db }) => {
              getDoc(doc(db, 'users', user.uid)).then(userDoc => {
                if (userDoc.exists()) {
                   setCurrentUser({ ...user, ...userDoc.data() });
                } else {
                   // During sign-up this can run before the profile doc is written:
                   // keep the profile already set by handleAuth instead of overwriting it.
                   setCurrentUser((prev) => (prev?.uid === user.uid && prev.username ? prev : user));
                }
                setAuthLoading(false);
              }).catch(err => {
                 console.error("Auth DB Error:", err);
                 setCurrentUser(user);
                 setAuthLoading(false);
              });
           })
        });
      } else {
        setCurrentUser(null);
        setAuthLoading(false);
        setTransactions([]);
        setBudgets({ ...EMPTY_BUDGETS });
        setCustomCategories({ expense: [], income: [], classifications: {} });
        setCreditCards([]);
      }
    });

    return () => unsubscribe();
  }, []);

  // Fetch user projects
  useEffect(() => {
    if (currentUser) {
      getUserProjects(currentUser.uid)
        .then((list) => {
          setProjects(list);
          // Keeps the active project across a reload (never in the URL, D2).
          const saved = sessionStorage.getItem('karonte_project_' + currentUser.uid);
          if (saved && list.some((p) => p.id === saved)) setActiveProjectId(saved);
        })
        .catch((err) => { console.error(err); notifyError('Não foi possível carregar os projetos. Recarregue o app.'); })
        .finally(() => setProjectsReady(true));
    } else {
      setProjectsReady(false);
    }
  }, [currentUser]);

  // Fetch invites and notifications
  useEffect(() => {
    if (!currentUser) return;
    const email = (currentUser.email || '').trim().toLowerCase();
    if (email) {
      getInvitesByEmail(email).then(setInvites).catch(console.error);
    }
    getNotifications(currentUser.uid).then(setNotifications).catch(console.error);
  }, [currentUser]);

  // Fetch tasks for active project
  useEffect(() => {
    if (!currentUser || !activeProjectId) {
      setTasks([]);
      return;
    }
    setTasksLoading(true);
    getProjectTasks(activeProjectId)
      .then(setTasks)
      .catch(console.error)
      .finally(() => setTasksLoading(false));
  }, [currentUser, activeProjectId]);

  // Keep default tab consistent when switching project
  useEffect(() => {
    setTasksTab('pendentes');
  }, [activeProjectId]);

  const sortedAndFilteredTasks = useMemo(() => {
    const filtered = tasks.filter(t => (tasksTab === 'concluidas' ? !!t.completed : !t.completed));

    const getDateMs = (val) => {
      if (!val) return 0;
      const ms = new Date(val).getTime();
      return Number.isFinite(ms) ? ms : 0;
    };

    const withIndex = filtered.map((t, idx) => ({ t, idx }));

    withIndex.sort((a, b) => {
      const A = a.t;
      const B = b.t;

      if (tasksSort === 'title') {
        const at = (A.title || '').toString().toLowerCase();
        const bt = (B.title || '').toString().toLowerCase();
        const cmp = at.localeCompare(bt, 'pt-BR');
        return cmp !== 0 ? cmp : (a.idx - b.idx);
      }

      if (tasksSort === 'metaValue') {
        const av = Number(A.metaValue) || 0;
        const bv = Number(B.metaValue) || 0;
        if (bv !== av) return bv - av; // maior valor primeiro
        return a.idx - b.idx;
      }

      if (tasksSort === 'createdAt') {
        const ad = getDateMs(A.createdAt);
        const bd = getDateMs(B.createdAt);
        if (bd !== ad) return bd - ad; // mais recente primeiro
        return a.idx - b.idx;
      }

      // default: updatedAt
      const ad = getDateMs(A.updatedAt || A.createdAt);
      const bd = getDateMs(B.updatedAt || B.createdAt);
      if (bd !== ad) return bd - ad; // mais recente primeiro
      return a.idx - b.idx;
    });

    return withIndex.map(x => x.t);
  }, [tasks, tasksTab, tasksSort]);

  // Fetch user data when currentUser or activeProjectId or projects changes.
  // Não depende de `transactions` para evitar loops de reload.
  useEffect(() => {
    const fetchData = async () => {
       if (!currentUser) return;
       setDataLoading(true);
       setLoadError(false);
       try {
         let budgetOwnerId = currentUser.uid;
         const activeProject = activeProjectId
           ? projects.find((p) => p.id === activeProjectId)
           : null;
         if (activeProject) budgetOwnerId = activeProject.userId;
         const categoryOwnerId = budgetOwnerId;

         const txs = await loadTransactionsForScope({
           userId: currentUser.uid,
           projectId: activeProjectId || null,
           monthsBack: 18,
         });
         setTransactions(txs);
         setLoadedScopeKey(getScopeKey(currentUser.uid, activeProjectId || null));

         const userBudgets = await getUserBudgets(budgetOwnerId, activeProjectId);
         setBudgets(userBudgets);

         const cats = await getUserCategories(categoryOwnerId);
         setCustomCategories(cats);

         const cards = await getCreditCards(currentUser.uid, activeProjectId);
         setCreditCards(cards);

         if (currentUser.role === 'admin') {
            const allU = await getAllUsers();
            setUsers(allU);
         }
       } catch (error) {
         console.error("Error fetching data:", error);
         setLoadError(true);
       } finally {
         setDataLoading(false);
       }
    };
    fetchData();
  }, [currentUser?.uid, currentUser?.role, activeProjectId, projects, reloadKey]);

  useEffect(() => {
    if (!dataLoading) { setSlowLoad(false); return undefined; }
    const timer = setTimeout(() => setSlowLoad(true), 10000);
    return () => clearTimeout(timer);
  }, [dataLoading]);

  // RECURRING TRANSACTIONS: grava os clones que faltam (até o mês atual, mesmo em dia futuro).
  // IDs determinísticos {raizId}_{AAAA-MM}: rodar de novo (recarga, outra aba) não duplica.
  // Ocorrências excluídas ficam em `skippedMonths` da raiz e não voltam (utils/recurrence.js).
  // Depende apenas de transactions.length, não do array inteiro.
  useEffect(() => {
    if (!currentUser || currentUser.role === 'admin' || dataLoading) return;
    // Só depois de carregar este escopo (a lista começa vazia e pareceria "todos os meses faltam").
    if (loadedScopeKey !== getScopeKey(currentUser.uid, activeProjectId || null)) return;
    let cancelled = false;

    const runRecurrences = async () => {
      try {
        const created = await syncRecurrences({
          userId: currentUser.uid,
          transactions,
          projectId: activeProjectId,
        });
        if (created.length > 0) {
          const scopeKey = getScopeKey(currentUser.uid, activeProjectId);
          const cache = getScopeCache(scopeKey);
          const merged = addTransactionsToCache(cache, created);
          if (!cancelled) setTransactions(merged);
        }
      } catch (error) {
        console.error('Erro ao gerar recorrências:', error);
      }
    };

    runRecurrences();
    return () => { cancelled = true; };
  }, [currentUser?.uid, currentUser?.role, dataLoading, activeProjectId, loadedScopeKey, transactions.length]);


  // --------- AUTH LOGIC ---------
  const handleAuth = async (e) => {
    e.preventDefault();
    setAuthError('');

    if (authMode === 'register' && authPassword !== authConfirmPassword) {
      setAuthError('As senhas não coincidem. Verifique e tente novamente.');
      return;
    }

    authInFlightRef.current = true;
    try {
      if (authMode === 'login') {
         await login(authEmail, authPassword);
      } else {
         const registered = await register(authEmail, authPassword, authFullName, authUsername);
         // Show the chosen name right away (the auth observer may have read the profile before it existed).
         if (registered?.uid) setCurrentUser(registered);
      }
      setAuthUsername(''); setAuthEmail(''); setAuthPassword(''); setAuthFullName(''); setAuthConfirmPassword('');
    } catch (error) {
       console.error(error.message);
       setAuthError(getAuthErrorMessage(error, authMode));
       sessionUidRef.current = auth.currentUser?.uid ?? null;
    } finally {
      authInFlightRef.current = false;
    }
  };

  const handleLogout = async () => {
     await logout();
  };

  // --------- ADMIN PANEL LOGIC ---------
  const handleToggleUserStatus = async (id, currentStatus) => {
    if (id === currentUser.uid) return;
    try {
      await toggleUserStatus(id, currentStatus);
      setUsers(users.map(u => u.id === id ? { ...u, active: !u.active } : u));
    } catch(err) { console.error('Erro ao alterar status', err); }
  };

  const handleStartEditUsername = (u) => {
    setEditingUserId(u.id);
    setEditingValue(u.username);
    setResetSentId(null);
  };

  const handleSaveUsername = async (id) => {
    const trimmed = editingValue.trim();
    if (!trimmed) { setEditingUserId(null); return; }
    try {
      await updateUsername(id, trimmed);
      setUsers(users.map(u => u.id === id ? { ...u, username: trimmed } : u));
      if (currentUser.uid === id) setCurrentUser({...currentUser, username: trimmed});
    } catch (err) { console.error('Erro ao atualizar nome', err); }
    setEditingUserId(null);
  };

  const handleSendPasswordReset = async (uid, email) => {
    try {
      await sendPasswordReset(email);
      setResetSentId(uid);
      setTimeout(() => setResetSentId(prev => prev === uid ? null : prev), 4000);
    } catch(err) { console.error('Erro ao enviar reset', err); }
  };

  const handleChangeOwnPassword = async (e) => {
    e.preventDefault();
    if (!canSubmitPasswordChange(adminOwnCurrentInput, adminOwnPassInput, adminOwnConfirmInput)) {
      setAdminOwnPassMsg(`Informe a senha atual e repita a nova, com pelo menos ${MIN_NEW_PASSWORD} caracteres.`);
      return;
    }
    try {
      await changePasswordWithCurrent(auth.currentUser, adminOwnCurrentInput, adminOwnPassInput);
      setAdminOwnPassMsg('Senha alterada com sucesso!');
      setAdminOwnCurrentInput('');
      setAdminOwnPassInput('');
      setAdminOwnConfirmInput('');
      setTimeout(() => { setAdminOwnPassMsg(''); setAdminOwnPassVisible(false); }, 3000);
    } catch (err) {
      setAdminOwnPassMsg(passwordChangeError(err));
    }
  };

  // --------- TRANSACTION FORM MASK & LOGIC ---------
  const handleAmountChange = (e) => {
    let value = e.target.value.replace(/\D/g, ''); 
    if (value === '') { setAmount(''); return; }
    const num = parseInt(value, 10) / 100;
    const formatted = num.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    setAmount(formatted);
  };

  const toTransactionDateInput = (iso) => {
    const d = new Date(iso || Date.now());
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };

  const resetTransactionForm = () => {
    setEditingTransactionId(null);
    setDescription('');
    setAmount('');
    setCategory('');
    setType('expense');
    setIsRecurring(false);
    setIsInstallment(false);
    setInstallmentTotal('2');
    setInstallmentCurrent('1');
    setPaymentMethod('avulsa');
    setSelectedCardId('');
    setFormError('');
    const now = new Date();
    const isCurrentPeriod = selectedMonth === now.getMonth() + 1 && selectedYear === now.getFullYear();
    const dateRef = isCurrentPeriod ? now : new Date(selectedYear, selectedMonth - 1, 1, 12, 0, 0);
    setTransactionDate(toTransactionDateInput(dateRef.toISOString()));
  };

  const closeTransactionDrawer = () => {
    closeLayer();
    resetTransactionForm();
  };

  const openTransactionForEdit = (tx) => {
    if (!tx) return;
    setEditingTransactionId(tx.id);
    setDescription(tx.description || '');
    setAmount(formatMoney(tx.amount));
    setType(tx.type || 'expense');
    setCategory(getTransactionCategoryLabel(tx));
    setIsRecurring(!!tx.isRecurring);
    setIsInstallment(!!tx.isInstallment);
    setInstallmentTotal(String(tx.installments || 2));
    setInstallmentCurrent(String(tx.installmentNumber || 1));
    setPaymentMethod(tx.paymentMethod || 'avulsa');
    setSelectedCardId(tx.cardId || '');
    setTransactionDate(toTransactionDateInput(tx.date));
    setFormError('');
    openLayer('tx');
  };

  const handleSaveTransaction = async (e) => {
    e.preventDefault();
    if (!description || !amount || !category) return;
    setFormError('');
    if (!caps.canEditTransactions) return;
    
    const numericAmount = parseFloat(amount.replace(/\./g, '').replace(',', '.'));
    if (isNaN(numericAmount) || numericAmount <= 0) {
      setFormError('Informe um valor maior que zero.');
      return;
    }

    if (type === 'expense' && paymentMethod === 'card') {
      if (!selectedCardId) {
        setFormError('Selecione um cartão de crédito.');
        return;
      }
    }

    if (type === 'expense' && isInstallment) {
      const total = parseInt(installmentTotal, 10) || 0;
      const current = parseInt(installmentCurrent, 10) || 0;
      if (total < 2) {
        setFormError('Informe pelo menos 2 parcelas.');
        return;
      }
      if (total > MAX_INSTALLMENTS) {
        setFormError(`O máximo é de ${MAX_INSTALLMENTS} parcelas.`);
        return;
      }
      if (current < 1 || current > total) {
        setFormError('A parcela atual deve estar entre 1 e o total de parcelas.');
        return;
      }
    }

    const now = new Date();
    const [year, month, day] = (transactionDate || '').split('-').map(Number);
    const dateObj = year && month && day
      ? new Date(year, month - 1, day, 12, 0, 0)
      : (selectedMonth === now.getMonth() + 1 && selectedYear === now.getFullYear()
        ? now
        : new Date(selectedYear, selectedMonth - 1, 1, 12, 0, 0));
    
    const newTransaction = {
      description,
      amount: numericAmount,
      type,
      // Receita também pode repetir (salário); parcelado não repete (as parcelas já são gravadas).
      isRecurring: isRecurring && !(type === 'expense' && isInstallment),
      date: dateObj.toISOString(),
      displayDate: dateObj.toLocaleDateString('pt-BR'),
      ...buildTransactionCategoryFields(category, type, customCategories),
    };

    if (type === 'expense') {
      newTransaction.paymentMethod = paymentMethod;
      if (paymentMethod === 'card') {
        newTransaction.cardId = selectedCardId;
      } else {
        newTransaction.cardId = null;
      }
      if (isInstallment) {
        newTransaction.isInstallment = true;
        newTransaction.installments = parseInt(installmentTotal, 10);
        newTransaction.installmentNumber = parseInt(installmentCurrent, 10);
      } else {
        newTransaction.isInstallment = false;
        newTransaction.installments = null;
        newTransaction.installmentNumber = null;
      }
    } else {
      newTransaction.isInstallment = false;
      newTransaction.paymentMethod = null;
      newTransaction.cardId = null;
      newTransaction.installments = null;
      newTransaction.installmentNumber = null;
    }
    
    try {
      if (editingTransactionId) {
        const existing = transactions.find((t) => t.id === editingTransactionId);
        const updatedPayload = {
          ...newTransaction,
          source: existing?.source,
          importBatchId: existing?.importBatchId,
          importedAt: existing?.importedAt,
          rawDescription: existing?.rawDescription,
          duplicateHash: existing?.duplicateHash,
        };
        const savedDoc = await updateTransaction(editingTransactionId, updatedPayload);
        const merged = { ...existing, ...savedDoc };
        const scopeKey = getScopeKey(currentUser.uid, activeProjectId);
        setTransactions(updateTransactionInCache(getScopeCache(scopeKey), merged));
        recordActivityRef.current(ACTIVITY_TYPES.TRANSACTION_UPDATED, savedDoc.id, {
          amount: numericAmount,
          categoryName: getTransactionCategoryLabel(merged),
          type,
          description,
        });
        closeTransactionDrawer();
        return;
      }

      const createdByName = currentUser?.username || currentUser?.displayName || currentUser?.email || currentUser?.uid;

      // Compra parcelada: grava TODAS as parcelas restantes (uma por mês, mesmo grupo).
      if (newTransaction.isInstallment) {
        const groupId = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        const docs = buildInstallmentGroup(
          { ...newTransaction, createdByName },
          {
            groupId,
            total: newTransaction.installments,
            current: newTransaction.installmentNumber,
            firstDate: dateObj,
          }
        );
        const savedDocs = await setTransactionsWithIds(docs, activeProjectId);
        const scopeKey = getScopeKey(currentUser.uid, activeProjectId);
        setTransactions(addTransactionsToCache(getScopeCache(scopeKey), savedDocs));
        recordActivityRef.current(ACTIVITY_TYPES.TRANSACTION_CREATED, savedDocs[0].id, {
          amount: numericAmount,
          categoryName: getTransactionCategoryLabel(savedDocs[0]),
          type,
        });
        closeTransactionDrawer();
        return;
      }

      const savedDoc = await addTransaction({ ...newTransaction, createdByName }, activeProjectId);
      const scopeKey = getScopeKey(currentUser.uid, activeProjectId);
      setTransactions(addTransactionsToCache(getScopeCache(scopeKey), [savedDoc]));
      recordActivityRef.current(ACTIVITY_TYPES.TRANSACTION_CREATED, savedDoc.id, {
        amount: numericAmount,
        categoryName: getTransactionCategoryLabel(savedDoc),
        type,
      });
      closeTransactionDrawer();
    } catch(err) { 
      console.error('Erro ao salvar transação:', err);
      setFormError('Não foi possível salvar o lançamento. Verifique a conexão e tente de novo.'); 
    }
  };

  const handleStatementImportBatch = async (rows) => {
    const createdByName =
      currentUser?.username || currentUser?.displayName || currentUser?.email || currentUser?.uid;

    const payloads = rows.map((row) => {
      const categoryFields = buildTransactionCategoryFields(
        row.category,
        row.type,
        customCategories
      );
      return { ...row, ...categoryFields, createdByName };
    });

    const { created, failed } = await addTransactionsBatch(payloads, activeProjectId);
    if (created.length) {
      const scopeKey = getScopeKey(currentUser.uid, activeProjectId);
      setTransactions(addTransactionsToCache(getScopeCache(scopeKey), created));
    }
    return { created, failed };
  };

  const fetchTransactionsForImportWindow = useCallback(async ({ startDate, endDate }) => {
    if (!currentUser?.uid) return [];
    return loadTransactionsForImportWindow({
      userId: currentUser.uid,
      projectId: activeProjectId || null,
      startDate,
      endDate,
      inMemoryTransactions: transactions,
    });
  }, [currentUser?.uid, activeProjectId, transactions]);

  const handleImportBatchComplete = async (batchPayload) => {
    const createdByName =
      currentUser?.username || currentUser?.displayName || currentUser?.email || currentUser?.uid;

    await saveImportBatch(batchPayload.importBatchId, {
      projectId: activeProjectId || null,
      type: batchPayload.type || 'statement',
      fileNames: batchPayload.fileNames || [],
      importedAt: batchPayload.importedAt,
      status: batchPayload.counts?.failed > 0 ? 'partial' : 'completed',
      counts: batchPayload.counts,
      importedTransactionIds: batchPayload.importedTransactionIds || [],
      importedInvoiceIds: batchPayload.importedInvoiceIds || [],
      failedRows: batchPayload.failedRows || [],
      skippedRows: batchPayload.skippedRows || [],
      createdByName,
      importFingerprint: batchPayload.importFingerprint || null,
      periodStart: batchPayload.periodStart || null,
      periodEnd: batchPayload.periodEnd || null,
      metadata: batchPayload.metadata || {},
    });

    recordActivityRef.current(ACTIVITY_TYPES.IMPORT_COMPLETED, batchPayload.importBatchId, {
      count: batchPayload.counts?.imported || 0,
      type: batchPayload.type || 'statement',
      fileNames: batchPayload.fileNames || [],
    });
  };

  const handleSaveInvoice = async (draft) => {
    const createdByName =
      currentUser?.username || currentUser?.displayName || currentUser?.email || currentUser?.uid;
    const importBatchId = crypto.randomUUID();
    const importedAt = new Date().toISOString();
    const issueDate = draft.issueDate
      ? new Date(`${draft.issueDate}T12:00:00`)
      : new Date();
    const categoryFields = buildTransactionCategoryFields(
      draft.category,
      'expense',
      customCategories
    );

    const invoicePayload = {
      issuerName: draft.issuerName,
      issuerDocument: draft.issuerDocument,
      accessKey: draft.accessKey,
      invoiceNumber: draft.invoiceNumber,
      series: draft.series,
      issueDate: issueDate.toISOString(),
      issueDateDisplay: issueDate.toLocaleDateString('pt-BR'),
      totalAmount: draft.totalAmount,
      items: draft.items || [],
      purchaseDescription: draft.purchaseDescription,
      type: 'expense',
      category: draft.category,
      notes: draft.notes || '',
      sourceFormat: draft.sourceFormat,
      importBatchId,
      extractedAt: importedAt,
      ...categoryFields,
      createdByName,
    };

    const savedInvoice = await savePurchaseInvoice(invoicePayload, activeProjectId);

    const savedTx = await addTransaction(
      {
        description: draft.purchaseDescription,
        amount: draft.totalAmount,
        type: 'expense',
        ...categoryFields,
        date: issueDate.toISOString(),
        displayDate: issueDate.toLocaleDateString('pt-BR'),
        paymentMethod: 'avulsa',
        source: 'invoice_import',
        importBatchId,
        importedAt,
        invoiceId: savedInvoice.id,
        createdByName,
      },
      activeProjectId
    );

    const scopeKey = getScopeKey(currentUser.uid, activeProjectId);
    setTransactions(addTransactionsToCache(getScopeCache(scopeKey), [savedTx]));

    await saveImportBatch(importBatchId, {
      projectId: activeProjectId || null,
      type: 'invoice',
      fileNames: draft.sourceFileName ? [draft.sourceFileName] : [],
      importedAt,
      status: 'completed',
      counts: {
        detected: 1,
        imported: 1,
        failed: 0,
        ignored: 0,
        duplicates: 0,
      },
      importedTransactionIds: [savedTx.id],
      importedInvoiceIds: [savedInvoice.id],
      failedRows: [],
      skippedRows: [],
      createdByName,
      metadata: { purchaseDescription: draft.purchaseDescription },
    });

    recordActivityRef.current(ACTIVITY_TYPES.IMPORT_COMPLETED, importBatchId, {
      count: 1,
      type: 'invoice',
      fileNames: draft.sourceFileName ? [draft.sourceFileName] : [],
    });

    return {
      ...savedInvoice,
      linkedTransactionId: savedTx.id,
      purchaseDescription: draft.purchaseDescription,
      totalAmount: draft.totalAmount,
    };
  };

  const handleUndoImport = async ({ importedIds, importBatchId, count }) => {
    if (!importedIds?.length) return;
    if (activeProjectId && !canDeleteInProject) {
      throw new Error('Você não tem permissão para desfazer importações neste projeto.');
    }
    await deleteTransactionsByIds(importedIds);
    const scopeKey = getScopeKey(currentUser.uid, activeProjectId);
    setTransactions(removeTransactionsFromCache(getScopeCache(scopeKey), importedIds));
    if (importBatchId) {
      await markImportBatchUndone(importBatchId);
    }
    recordActivityRef.current(ACTIVITY_TYPES.IMPORT_UNDONE, importBatchId || 'import-batch', {
      count: count || importedIds.length,
    });
  };

  const handleCreateProject = async () => {
    if (!newProjectName.trim()) return;
    try {
      const proj = await createProject(newProjectName.trim(), newProjectType);
      setProjects(prev => [...prev, proj]);
      setShowProjectModal(false);
      setNewProjectName('');
      setNewProjectType('default');
      setActiveProjectId(proj.id);
    } catch (err) { notifyError('Não foi possível criar o projeto. Tente de novo.'); }
  };

  const handleConfirmDeleteProject = async () => {
    if (!projectToDelete) return;
    try {
      await deleteProject(projectToDelete.id);
      setProjects(prev => prev.filter(p => p.id !== projectToDelete.id));
      if (activeProjectId === projectToDelete.id) setActiveProjectId(null);
      if (activeProjectId === projectToDelete.id) navigate('/inicio', { replace: true });
      setProjectToDelete(null);
    } catch (err) { notifyError('Não foi possível excluir o projeto. Tente de novo.'); }
  };

  const openTaskModal = (task = null) => {
    const meta = Number(task?.metaValue) || 0;
    const parcelas = Number(task?.parcelas) || 0;
    const paid = Number(task?.paidAmount) || 0;
    const parcelaValue = computeParcelaValue(meta, parcelas);
    const parcelasPagas = computeParcelasPagas(paid, parcelaValue, parcelas);

    setTaskEditId(task ? task.id : null);
    setTaskTitleInput(task ? task.title : '');
    setTaskTypeInput(task?.type || 'tarefa');
    setTaskMetaValueInput(task?.metaValue != null && meta > 0 ? formatMoney(meta) : '');
    setTaskParcelasInput(parcelas > 0 ? String(parcelas) : '');
    setTaskParcelaValueInput(parcelaValue > 0 ? formatMoney(parcelaValue) : '');
    setTaskParcelasPaidInput(parcelasPagas > 0 ? String(parcelasPagas) : '');
    setTaskCommentInput('');
    openLayer('task');
  };

  const closeTaskModal = () => {
    closeLayer();
    setTaskTitleInput('');
    setTaskEditId(null);
    setTaskTypeInput('tarefa');
    setTaskMetaValueInput('');
    setTaskParcelasInput('');
    setTaskParcelaValueInput('');
    setTaskParcelasPaidInput('');
    setTaskCommentInput('');
  };

  const openPaymentModal = (task) => {
    setTaskToPay(task);
    setPaymentAmountInput('');
    setPaymentParcelasInput('');
    setPaymentMode('valor');
    openLayer('payment');
  };

  const handleAddPayment = async () => {
    if (!taskToPay) return;

    const meta = Number(taskToPay.metaValue) || 0;
    const parcelas = Number(taskToPay.parcelas) || 0;
    const parcelaValue = (meta > 0 && parcelas > 0) ? (meta / parcelas) : 0;

    let amount = 0;
    if (paymentMode === 'parcelas') {
      const n = parseInt(paymentParcelasInput, 10) || 0;
      amount = parcelaValue > 0 ? (n * parcelaValue) : 0;
    } else {
      amount = parseMoneyInput(paymentAmountInput);
    }
    if (!taskToPay || amount <= 0) return;
    setPaymentSaving(true);
    try {
      const currentPaid = Number(taskToPay.paidAmount) || 0;
      const newPaid = currentPaid + amount;
      await updateTask(taskToPay.id, { paidAmount: newPaid });
      setTasks(prev => prev.map(t => t.id === taskToPay.id ? { ...t, paidAmount: newPaid } : t));
      recordActivityRef.current(ACTIVITY_TYPES.TASK_PAYMENT, taskToPay.id, {
        amount,
        title: taskToPay.title,
      });
      closePaymentModal();
    } catch (err) {
      console.error('Erro ao registrar pagamento:', err);
      notifyError('Não foi possível registrar o pagamento. Tente de novo.');
    } finally {
      setPaymentSaving(false);
    }
  };

  const editingTask = useMemo(
    () => (taskEditId ? tasks.find((t) => t.id === taskEditId) || null : null),
    [tasks, taskEditId]
  );

  const handleAddTaskComment = async () => {
    if (!taskEditId || !taskCommentInput.trim() || !canAddToProject) return;
    setTaskCommentSaving(true);
    try {
      const comments = await appendTaskComment(
        taskEditId,
        editingTask?.comments,
        taskCommentInput,
        currentUser?.username || currentUser?.displayName || currentUser?.email || currentUser?.uid
      );
      setTasks((prev) => prev.map((t) => (t.id === taskEditId ? { ...t, comments } : t)));
      setTaskCommentInput('');
    } catch (err) {
      console.error('Erro ao adicionar comentário:', err);
      notifyError('Não foi possível enviar o comentário. Tente de novo.');
    } finally {
      setTaskCommentSaving(false);
    }
  };

  const handleSaveTask = async () => {
    if (!taskTitleInput.trim() || !currentUser || !activeProjectId) return;
    const parcelas = parseInt(taskParcelasInput, 10) || 0;
    const metaFromInput = parseMoneyInput(taskMetaValueInput);
    const parcelaFromInput = parseMoneyInput(taskParcelaValueInput);
    const metaValue = (metaFromInput > 0)
      ? metaFromInput
      : (parcelas > 0 && parcelaFromInput > 0 ? (parcelas * parcelaFromInput) : 0);

    const parcelasPagas = parseInt(taskParcelasPaidInput, 10) || 0;
    const creatingPaidAmount = (parcelas > 0 && parcelaFromInput > 0 && parcelasPagas > 0)
      ? (Math.min(parcelasPagas, parcelas) * parcelaFromInput)
      : null;
    // Ao editar, so recalcula o valor pago se o usuario mudou "parcelas pagas".
    const initialPaidAmount = taskEditId
      ? resolveEditedPaidAmount({
        existingPaid: editingTask?.paidAmount,
        existingMeta: editingTask?.metaValue,
        existingParcelas: editingTask?.parcelas,
        newParcelas: parcelas,
        newParcelaValue: parcelaFromInput,
        newParcelasPagas: parcelasPagas,
      })
      : creatingPaidAmount;

    setTaskSaving(true);
    try {
      if (taskEditId) {
        const payload = {
          title: taskTitleInput.trim(),
          type: taskTypeInput,
          metaValue,
          parcelas,
          ...(initialPaidAmount != null ? { paidAmount: initialPaidAmount } : {})
        };
        await updateTask(taskEditId, payload);
        setTasks(prev => prev.map(t => t.id === taskEditId ? { ...t, ...payload } : t));
        recordActivityRef.current(ACTIVITY_TYPES.TASK_UPDATED, taskEditId, { title: payload.title });
      } else {
        const payload = {
          title: taskTitleInput.trim(),
          type: taskTypeInput,
          metaValue,
          parcelas,
          paidAmount: initialPaidAmount != null ? initialPaidAmount : 0,
          createdByName: currentUser?.username || currentUser?.displayName || currentUser?.email || currentUser?.uid
        };
        const newTask = await addTask(activeProjectId, payload);
        recordActivityRef.current(ACTIVITY_TYPES.TASK_CREATED, newTask.id, { title: payload.title });
        try {
          const updated = await getProjectTasks(activeProjectId);
          setTasks(updated);
        } catch (_) {
          setTasks(prev => [newTask, ...prev]);
        }
      }
      closeTaskModal();
    } catch (err) {
      console.error('Erro ao salvar tarefa:', err);
      notifyError('Não foi possível salvar a tarefa. Verifique a conexão e o seu papel no projeto.');
    } finally {
      setTaskSaving(false);
    }
  };

  const handleToggleTaskComplete = async (task) => {
    if (!caps.canEditTasks) return;
    try {
      await updateTask(task.id, { completed: !task.completed });
      setTasks(prev => prev.map(t => t.id === task.id ? { ...t, completed: !t.completed } : t));
      if (!task.completed) {
        recordActivityRef.current(ACTIVITY_TYPES.TASK_COMPLETED, task.id, { title: task.title });
      }
    } catch (err) { notifyError('Não foi possível atualizar a tarefa. Tente de novo.'); }
  };

  const handleDeleteTask = async (taskId) => {
    const task = tasks.find((t) => t.id === taskId);
    if (!window.confirm(`Excluir a tarefa "${task?.title || ''}"? Esta ação não pode ser desfeita.`)) return;
    try {
      await deleteTask(taskId);
      setTasks(prev => prev.filter(t => t.id !== taskId));
      recordActivityRef.current(ACTIVITY_TYPES.TASK_DELETED, taskId, { title: task?.title });
    } catch (err) { notifyError('Não foi possível excluir a tarefa. Tente de novo.'); }
  };

  const handleAcceptInvite = async (invite) => {
    try {
      await acceptInvite(invite.id);
      const list = await getUserProjects(currentUser.uid);
      setProjects(list);
      setInvites(prev => prev.filter(i => i.id !== invite.id));
      closeLayer();
      setActiveProjectId(invite.projectId);
      notify(`Você entrou no projeto ${invite.projectName || ''}.`);
      recordActivityRef.current(ACTIVITY_TYPES.INVITE_ACCEPTED, invite.projectId, {
        projectName: invite.projectName,
      }, invite.projectId, invite.role);
      recordActivityRef.current(ACTIVITY_TYPES.COLLABORATOR_JOINED, invite.projectId, {}, invite.projectId, invite.role);
    } catch (err) {
      notifyError('Não foi possível aceitar o convite. Peça um convite novo ao dono do projeto.');
    }
  };

  const handleRejectInvite = async (inviteId) => {
    const invite = invites.find((i) => i.id === inviteId);
    try {
      await rejectInvite(inviteId);
      setInvites(prev => prev.filter(i => i.id !== inviteId));
      notify('Convite recusado.');
      recordActivityRef.current(ACTIVITY_TYPES.INVITE_REJECTED, invite?.projectId || inviteId, {
        projectName: invite?.projectName,
      }, invite?.projectId || null);
    } catch (err) {
      notifyError('Não foi possível recusar o convite. Tente de novo.');
    }
  };

  const handleDelete = async (id) => {
     if (!caps.canDelete) return;
     const tx = transactions.find((t) => t.id === id);
     const choice = await askChoice(buildDeleteChoices(tx, transactions));
     if (!choice) return;
     try {
       const scopeKey = getScopeKey(currentUser.uid, activeProjectId);
       const cache = getScopeCache(scopeKey);
       let idsToRemove = [id];

       if (tx?.parentId) {
         // Ocorrência de uma recorrência: a exclusão fica registrada na raiz (skippedMonths)
         // para a ocorrência não ser recriada na próxima recarga.
         const { rootId, skippedMonth } = await deleteRecurrenceOccurrence(tx);
         const root = rootId ? transactions.find((t) => t.id === rootId) : null;
         if (root && skippedMonth) {
           updateTransactionInCache(cache, {
             ...root,
             skippedMonths: [...new Set([...(root.skippedMonths || []), skippedMonth])],
           });
         }
         if (choice === 'end' && rootId) {
           // End the series in the month before this occurrence: nothing is generated from here on.
           const d = new Date(tx.date);
           const prev = previousMonth(d.getFullYear(), d.getMonth() + 1);
           const { recurrenceEnd } = await endRecurrenceSeries(rootId, prev.year, prev.month);
           const rootNow = transactions.find((t) => t.id === rootId);
           if (rootNow) {
             updateTransactionInCache(cache, {
               ...rootNow,
               skippedMonths: [...new Set([...(rootNow.skippedMonths || []), skippedMonth])],
               recurrenceEnd,
             });
           }
         }
       } else if (tx?.isRecurring) {
         // Raiz da recorrência: excluir já encerra a série. Opcionalmente apaga o histórico gerado.
         const generated = transactions.filter((t) => t.parentId === id).map((t) => t.id);
         const wipeHistory = generated.length > 0 && choice === 'series';
         if (wipeHistory) {
           await deleteRecurrenceSeries(id, generated);
           idsToRemove = [id, ...generated];
         } else {
           await deleteTransaction(id);
         }
       } else if (tx?.installmentGroupId) {
         const following = getFollowingInstallments(transactions, tx).map((t) => t.id);
         const alsoFollowing = following.length > 0 && choice === 'following';
         if (alsoFollowing) {
           await deleteTransactionsByIds([id, ...following]);
           idsToRemove = [id, ...following];
         } else {
           await deleteTransaction(id);
         }
       } else {
         await deleteTransaction(id);
       }

       setTransactions(removeTransactionsFromCache(cache, idsToRemove));
       recordActivityRef.current(ACTIVITY_TYPES.TRANSACTION_DELETED, id, {
         description: tx?.description,
       });
     } catch (err) { 
       console.error(err);
       notifyError('Não foi possível excluir o lançamento. Tente de novo.');
     }
  };


  // --------- DATA CALCULATIONS (hooks + utils) ---------

  const { activeProjectRole, canAddToProject, canDeleteInProject, canManageProject } = usePermissions({
    activeProjectId,
    projects,
    currentUserId: currentUser?.uid,
  });
  const caps = getCapabilities({ hasProject: Boolean(activeProjectId), role: activeProjectRole });

  const recordActivityRef = useRef(() => {});

  const activeProject = useMemo(
    () => (activeProjectId ? projects.find((p) => p.id === activeProjectId) || null : null),
    [projects, activeProjectId]
  );

  recordActivityRef.current = (type, entityId, metadata = {}, overrideProjectId = undefined, roleOverride = undefined) => {
    if (!currentUser) return;
    const projectId = overrideProjectId !== undefined ? overrideProjectId : (activeProjectId || null);
    const project = projectId ? projects.find((p) => p.id === projectId) : activeProject;
    const role = roleOverride !== undefined ? roleOverride : getProjectRole(project, currentUser.uid);
    if (!canLogActivity(projectId, role)) return; // "view" members cannot write logs (rules)
    const ownerId = project?.userId ?? currentUser.uid;
    logActivity({
      userId: ownerId,
      projectId,
      actorUid: currentUser.uid,
      actorName: currentUser.username || currentUser.displayName || currentUser.email || currentUser.uid,
      type,
      entityId,
      metadata,
    }).catch(console.error);
  };

  const openNewTransaction = () => { resetTransactionForm(); openLayer('tx'); };

  const openTransactionDrawerForDate = (dateOrTx) => {
    if (dateOrTx?.id) {
      openTransactionForEdit(dateOrTx);
      return;
    }
    resetTransactionForm();
    if (dateOrTx instanceof Date) {
      setTransactionDate(toTransactionDateInput(dateOrTx.toISOString()));
    } else if (dateOrTx && typeof dateOrTx === 'object') {
      const raw = dateOrTx.date || dateOrTx.createdAt;
      if (raw) {
        const d = new Date(raw);
        if (!Number.isNaN(d.getTime())) {
          setTransactionDate(toTransactionDateInput(d.toISOString()));
        }
      }
    }
    openLayer('tx');
  };

  const openCardDetails = () => navigate('/planejar/cartoes');

  const isFamilyProject = activeProject?.projectType === 'family';

  const categoryOwnerId = useMemo(
    () => activeProject?.userId ?? currentUser?.uid ?? null,
    [activeProject, currentUser]
  );

  const canEditCategories = caps.canEditCategories;

  // --------- ROUTE RESOLUTION ---------
  const routeContext = {
    hasProject: Boolean(activeProjectId),
    isFamily: isFamilyProject,
    canAdd: caps.canAdd,
    canEditCategories,
  };
  const { route, redirect, unavailable } = resolveRoute(path, routeContext);

  const {
    filteredTransactions,
    totalIncome,
    totalExpense,
    balance,
    categoryStats,
    monthlyEvolutionData,
    ruleStats,
    calculateForecast,
  } = useFinanceDerived({
    transactions,
    budgets,
    selectedMonth,
    selectedYear,
    expenseCategories,
    classifications: classificationsByName,
    customCategories,
  });

  const getCategoryBudgetInfoForCat = useCallback((catName, currentSpent) => {
    const { categoryId } = resolveCategoryForTransaction(catName, 'expense', customCategories);
    return getCategoryBudgetInfo(budgets, catName, currentSpent, categoryId);
  }, [budgets, customCategories]);

  const getCardInvoiceStatsForCard = (card, transactionsList) =>
    getCardInvoiceStats(card, transactionsList, selectedMonth, selectedYear);

  const handleTaskMoneyInput = (e, setter) => {
    let value = e.target.value.replace(/\D/g, '');
    if (value === '') { setter(''); return; }
    const num = parseInt(value, 10) / 100;
    setter(num.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  };

  const exportToCSV = () => {
    if (filteredTransactions.length === 0) return;
    const headers = ['Data', 'Descrição', 'Categoria', 'Tipo', 'Valor'];
    const rows = filteredTransactions.map(t => [
      t.displayDate,
      t.description,
      getTransactionCategoryLabel(t),
      t.type === 'income' ? 'Receita' : 'Despesa',
      t.amount.toString().replace('.', ',')
    ]);
    const csvContent = buildCsv(headers, rows);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `karonte_export_${selectedMonth}_${selectedYear}.csv`;
    link.click();
  };

  const getCatFill = (index) => chartTheme.palette[index % chartTheme.palette.length];
  const getCatTrack = () => 'var(--track)';
  // --------- HELPERS ---------
  const handleBudgetChange = (catName) => {
    if (!caps.canEditBudgets) return;
    const currentLimit = getBudgetLimitByName(budgets, catName);
    setActiveBudgetCat(catName);
    setBudgetInputValue(currentLimit > 0 ? currentLimit.toString() : '');
    openLayer('budget');
  };

  const handleConfirmBudget = async () => {
    const num = parseFloat(budgetInputValue.replace(',', '.'));
    if (isNaN(num) && budgetInputValue !== '') {
       notifyError('Digite um número válido para o limite.');
       return;
    }
    
    const finalVal = isNaN(num) ? 0 : num;
    const { categoryId } = resolveCategoryForTransaction(activeBudgetCat, 'expense', customCategories);
    const newBudgets = setBudgetLimit(budgets, activeBudgetCat, categoryId, finalVal);

    try {
       const budgetOwnerId = activeProject?.userId ?? currentUser?.uid;
       await saveUserBudgets(newBudgets, activeProjectId, budgetOwnerId);
       setBudgets(newBudgets);
       closeLayer();
       recordActivityRef.current(ACTIVITY_TYPES.BUDGET_UPDATED, categoryId, {
         categoryName: activeBudgetCat,
         amount: finalVal,
       });
    } catch(err) { notifyError('Não foi possível salvar o limite. Tente de novo.');}
  };

  // --------- AI MONTHLY INSIGHTS LOGIC ---------
  
  const buildMonthlyInsightContext = (month, year) => {
    const monthTransactions = transactions.filter(t => {
      const d = new Date(t.date);
      return d.getMonth() + 1 === month && d.getFullYear() === year;
    });

    const income = monthTransactions.filter(t => t.type === 'income').reduce((acc, crr) => acc + crr.amount, 0);
    const expense = monthTransactions.filter(t => t.type === 'expense').reduce((acc, crr) => acc + crr.amount, 0);
    
    // Group by category to find top expense
    const catAnalysis = {};
    monthTransactions.filter(t => t.type === 'expense').forEach(t => {
       const label = getTransactionCategoryLabel(t);
       catAnalysis[label] = (catAnalysis[label] || 0) + t.amount;
    });
    
    const sortedCats = Object.entries(catAnalysis).sort((a, b) => b[1] - a[1]);
    const topCategory = sortedCats.length > 0 ? sortedCats[0][0] : 'Nenhuma';

    return { month, year, income, expense, balance: income - expense, topCategory };
  };

  const generateMonthlyInsight = async (month, year) => {
    if (!currentUser) return null;
    
    // 1. Check Cache
    const cached = await getCachedInsight(currentUser.uid, month, year, activeProjectId);
    if (cached) return cached;

    // 2. Build Context
    const ctx = buildMonthlyInsightContext(month, year);
    
    // Fallback if no data
    if (ctx.income === 0 && ctx.expense === 0) {
      return `Ainda não tenho dados suficientes para o mês de ${month}/${year}. Assim que você registrar suas primeiras movimentações, poderei gerar um resumo inteligente para você!`;
    }

    // 3. Simulate IA response (Karonte Voice)
    // Here we could call a real LLM API, but we'll use a template that mimics the requested tone
    const insight = `Seu resumo de ${month}/${year} chegou.

Você teve R$ ${formatMoney(ctx.income)} em entradas e R$ ${formatMoney(ctx.expense)} em saídas, fechando o mês com um saldo de R$ ${formatMoney(ctx.balance)}. 

Notei que seu maior foco de gastos foi em **${ctx.topCategory}**. Se esse valor estiver dentro do planejado, ótimo! Caso contrário, que tal colocar um limite nessa categoria para o próximo mês?

Continue assim! Manter a constância é o segredo para sua liberdade financeira. No que mais posso te ajudar hoje?`;

    // 4. Save to Cache
    await saveInsightToCache(currentUser.uid, month, year, insight, activeProjectId);
    
    return insight;
  };

  // --------- CUSTOM CATEGORIES HANDLERS ---------
  const handleAddCustomCategory = async () => {
    const name = newCatName.trim();
    if (!name || !currentUser) return;
    if (!canEditCategories) {
      notifyError('Só o dono do projeto pode alterar categorias.');
      return;
    }
    const allForType = newCatType === 'expense' ? expenseCategories : incomeCategories;
    if (allForType.map(c => c.toLowerCase()).includes(name.toLowerCase())) {
      notifyError('Esta categoria já existe.');
      return;
    }
    const updated = {
      expense: [...customCategories.expense],
      income: [...customCategories.income],
      classifications: { ...customCategories.classifications },
      classificationsById: { ...(customCategories.classificationsById || {}) },
    };
    const formattedName = name.charAt(0).toUpperCase() + name.slice(1);
    const item = createCategoryItem(formattedName, newCatType);
    updated[newCatType].push(item);
    if (newCatType === 'expense') {
      updated.classifications[formattedName] = newCatClassification;
      updated.classificationsById[item.id] = newCatClassification;
    }
    setCatSaving(true);
    try {
      await saveUserCategories(categoryOwnerId, updated);
      setCustomCategories(updated);
      setNewCatName('');
    } catch (err) {
      notifyError('Não foi possível salvar a categoria. Tente de novo.');
    } finally {
      setCatSaving(false);
    }
  };

  const handleRemoveCustomCategory = async (catName) => {
    if (!currentUser) return;
    if (!canEditCategories) {
      notifyError('Só o dono do projeto pode alterar categorias.');
      return;
    }
    const updatedClassifications = { ...customCategories.classifications };
    delete updatedClassifications[catName];
    const updated = {
      expense: customCategories.expense.filter((c) => (typeof c === 'string' ? c : c.name) !== catName),
      income: customCategories.income.filter((c) => (typeof c === 'string' ? c : c.name) !== catName),
      classifications: updatedClassifications,
      classificationsById: Object.fromEntries(
        Object.entries(customCategories.classificationsById || {}).filter(([id]) => {
          const item = [...customCategories.expense, ...customCategories.income].find((c) => c.id === id);
          return item ? item.name !== catName : true;
        })
      ),
    };
    if (category === catName) setCategory('');
    try {
      await saveUserCategories(categoryOwnerId, updated);
      setCustomCategories(updated);
    } catch(err) {
      notifyError('Não foi possível remover a categoria. Tente de novo.');
    }
  };

  // --------- CREDIT CARDS HANDLERS ---------
  const handleCreateCreditCard = async (e) => {
    e.preventDefault();
    const name = newCardName.trim();
    if (!name || !currentUser || !caps.canEditBudgets) return;
    
    const limitNum = parseFloat(newCardLimit.replace(/\./g, '').replace(',', '.'));
    if (isNaN(limitNum) || limitNum <= 0) {
      notifyError('Informe um limite maior que zero.');
      return;
    }

    const closingDayNum = parseInt(newCardClosingDay, 10);
    const dueDayNum = parseInt(newCardDueDay, 10);
    if (closingDayNum < 1 || closingDayNum > 31 || dueDayNum < 1 || dueDayNum > 31) {
      notifyError('Fechamento e vencimento devem ser dias entre 1 e 31.');
      return;
    }

    setCardSavingActive(true);
    try {
      const savedCard = await addCreditCard({
        name,
        limit: limitNum,
        closingDay: closingDayNum,
        dueDay: dueDayNum
      }, activeProjectId);
      setCreditCards([...creditCards, savedCard]);
      recordActivityRef.current(ACTIVITY_TYPES.CARD_CREATED, savedCard.id, { name });
      setNewCardName('');
      setNewCardLimit('');
      setNewCardClosingDay(5);
      setNewCardDueDay(10);
    } catch (err) {
      console.error('Erro ao salvar cartão:', err);
      notifyError('Não foi possível cadastrar o cartão. Tente de novo.');
    } finally {
      setCardSavingActive(false);
    }
  };

  const handleDeleteCreditCard = async (cardId) => {
    if (!currentUser || !caps.canEditBudgets) return;
    const card = creditCards.find((c) => c.id === cardId);
    if (!window.confirm('Tem certeza de que deseja remover este cartão? As despesas associadas a ele continuarão existindo, mas perderão a associação com o cartão.')) {
      return;
    }
    try {
      await deleteCreditCard(cardId);
      setCreditCards(creditCards.filter(c => c.id !== cardId));
      if (selectedCardId === cardId) setSelectedCardId('');
      recordActivityRef.current(ACTIVITY_TYPES.CARD_DELETED, cardId, { name: card?.name });
    } catch (err) {
      console.error('Erro ao deletar cartão:', err);
      notifyError('Não foi possível excluir o cartão. Tente de novo.');
    }
  };

  const chatContext = useMemo(() => ({
    balance,
    totalExpense,
    totalIncome,
    categoryStats,
    calculateForecast,
    expenseCategories,
    customCategories,
    getCategoryBudgetInfoForCat,
  }), [
    balance,
    totalExpense,
    totalIncome,
    categoryStats,
    calculateForecast,
    expenseCategories,
    customCategories,
    getCategoryBudgetInfoForCat,
  ]);

  const chatAssistant = useChatAssistant({
    chatContext,
    selectedMonth,
    selectedYear,
    generateMonthlyInsight,
    transactions,
    setTransactions,
    customCategories,
    activeProjectId,
    calculateForecast,
    canAddToProject,
  });

  const { pushBotMessage } = chatAssistant;

  useEffect(() => {
    if (!currentUser || transactions.length === 0 || dataLoading) return undefined;
    const checkInsight = async () => {
      const today = new Date();
      const currentM = today.getMonth() + 1;
      const currentY = today.getFullYear();
      const lastCheck = localStorage.getItem(`karonte_last_insight_${currentUser.uid}`);
      if (lastCheck && lastCheck === `${currentM}_${currentY}`) return;
      const prevDate = new Date();
      prevDate.setMonth(today.getMonth() - 1);
      const insight = await generateMonthlyInsight(prevDate.getMonth() + 1, prevDate.getFullYear());
      if (insight) {
        pushBotMessage(insight);
        localStorage.setItem(`karonte_last_insight_${currentUser.uid}`, `${currentM}_${currentY}`);
      }
    };
    checkInsight();
    return undefined;
  }, [currentUser, transactions.length, dataLoading, generateMonthlyInsight, pushBotMessage]);

  const closePaymentModal = () => {
    closeLayer();
    setTaskToPay(null);
    setPaymentAmountInput('');
    setPaymentParcelasInput('');
  };

  // Unknown or unavailable route: replace the URL, warn when it exists but is not allowed here.
  useEffect(() => {
    if (!currentUser || currentUser.role === 'admin' || !projectsReady || !redirect) return;
    const saved = sessionStorage.getItem('karonte_project_' + currentUser.uid);
    if (saved && !activeProjectId && projects.some((p) => p.id === saved)) return; // still restoring
    navigate(route.path, { replace: true });
    if (unavailable) notify('Esta tela não está disponível neste projeto.');
  }, [currentUser, projectsReady, redirect, unavailable, route.path, activeProjectId, projects, navigate]);

  // Removed from the active project (or project deleted elsewhere): back to Pessoal.
  const lastProjectName = useRef('');
  useEffect(() => {
    if (!projectsReady || !activeProjectId) return;
    if (activeProject) { lastProjectName.current = activeProject.name; return; }
    setActiveProjectId(null);
    navigate('/inicio', { replace: true });
    notify('Você não tem mais acesso a ' + (lastProjectName.current || 'este projeto') + '.');
  }, [projectsReady, activeProjectId, activeProject, navigate]);

  // Each screen change (and opening the selector) re-reads the list, so role changes and removals show up.
  const selectorOpen = layer === 'projects';
  useEffect(() => {
    if (!currentUser?.uid || currentUser.role === 'admin') return;
    getUserProjects(currentUser.uid)
      .then((list) => setProjects((prev) => (JSON.stringify(prev) === JSON.stringify(list) ? prev : list)))
      .catch(console.error);
  }, [path, selectorOpen, currentUser?.uid, currentUser?.role]);

  const { setChatOpen } = chatAssistant;
  useEffect(() => { setChatOpen(layer === 'assistant'); }, [layer, setChatOpen]);

  // Remembers the active project for this tab only (reload keeps the screen).
  useEffect(() => {
    if (!currentUser || !projectsReady) return;
    const key = 'karonte_project_' + currentUser.uid;
    if (activeProjectId) sessionStorage.setItem(key, activeProjectId);
    else sessionStorage.removeItem(key);
  }, [currentUser, projectsReady, activeProjectId]);

  const selectProject = (id) => {
    setActiveProjectId(id);
    const project = projects.find((p) => p.id === id);
    const role = id ? getProjectRole(project, currentUser.uid) : null;
    const next = getCapabilities({ hasProject: Boolean(id), role });
    const nextContext = {
      hasProject: Boolean(id),
      isFamily: project?.projectType === 'family',
      canAdd: next.canAdd,
      canEditCategories: next.canEditCategories,
    };
    const current = findRoute(path);
    if (!current || !isVisible(current, nextContext)) navigate('/inicio', { replace: true });
  };

  // The settings screen edits the active project.
  useEffect(() => {
    if (route.view !== 'project' || !activeProject) return;
    setProjectSettingsId(activeProject.id);
    setRenameProjectValue(activeProject.name || '');
    setProjectTypeInput(activeProject.projectType || 'default');
    setFamilyConfigInput({ ...DEFAULT_FAMILY_CONFIG, ...(activeProject.familyConfig || {}) });
  }, [route.view, activeProject?.id]);

  const handleSaveOwnUsername = async (name) => {
    if (!name) return;
    try {
      await updateUsername(currentUser.uid, name);
      setCurrentUser((prev) => ({ ...prev, username: name }));
      notify('Nome atualizado.');
    } catch {
      notifyError('Não foi possível salvar o nome. Tente de novo.');
    }
  };

  const handleChangePassword = async (currentPassword, password) => {
    try {
      await changePasswordWithCurrent(auth.currentUser, currentPassword, password);
      notify('Senha alterada.');
      return true;
    } catch (err) {
      notifyError(passwordChangeError(err));
      return false;
    }
  };

  const handleMarkAllRead = () => {
    const unread = notifications.filter((n) => !n.read);
    Promise.all(unread.map((n) => markNotificationRead(n.id)))
      .then(() => setNotifications((prev) => prev.map((n) => ({ ...n, read: true }))))
      .catch(() => notifyError('Não foi possível marcar como lidas. Tente de novo.'));
  };

  // ================= VIEWS =================

  if (authLoading) {
    return <LoadingView />;
  }

  if (!currentUser) {
    return (
      <AuthView
        authMode={authMode}
        authFullName={authFullName}
        authUsername={authUsername}
        authEmail={authEmail}
        authPassword={authPassword}
        authConfirmPassword={authConfirmPassword}
        authError={authError}
        onSubmit={once('auth', handleAuth)}
        onFullNameChange={setAuthFullName}
        onUsernameChange={setAuthUsername}
        onEmailChange={setAuthEmail}
        onPasswordChange={setAuthPassword}
        onConfirmPasswordChange={setAuthConfirmPassword}
        onToggleMode={() => { setAuthMode(authMode === 'login' ? 'register' : 'login'); setAuthError(''); }}
      />
    );
  }

  if (currentUser.role === 'admin') {
    return (
      <AdminApp
        theme={theme}
        users={users}
        currentUser={currentUser}
        editingUserId={editingUserId}
        editingValue={editingValue}
        resetSentId={resetSentId}
        adminOwnPassVisible={adminOwnPassVisible}
        adminOwnPassInput={adminOwnPassInput}
        adminOwnPassMsg={adminOwnPassMsg}
        onToggleTheme={toggleTheme}
        onToggleOwnPassForm={() => { setAdminOwnPassVisible((v) => !v); setAdminOwnPassMsg(''); }}
        onOwnPassInputChange={setAdminOwnPassInput}
        adminOwnCurrentInput={adminOwnCurrentInput}
        onOwnCurrentInputChange={setAdminOwnCurrentInput}
        adminOwnConfirmInput={adminOwnConfirmInput}
        onOwnConfirmInputChange={setAdminOwnConfirmInput}
        onChangeOwnPassword={once('password', handleChangeOwnPassword)}
        onLogout={handleLogout}
        onStartEditUsername={handleStartEditUsername}
        onSaveUsername={handleSaveUsername}
        onCancelEditUsername={() => setEditingUserId(null)}
        onEditingValueChange={setEditingValue}
        onSendPasswordReset={once((uid) => `reset:${uid}`, handleSendPasswordReset)}
        onToggleUserStatus={handleToggleUserStatus}
      />
    );
  }

  const monthLabel = new Date(selectedYear, selectedMonth - 1, 1).toLocaleDateString('pt-BR', { month: 'long' });

  const loading = !projectsReady || dataLoading;
  const view = route.view;

  // View: USER MAIN LAYOUT
  return (
    <>
      <MainShell
        route={route}
        ctx={routeContext}
        caps={caps}
        navigate={navigate}
        goBack={goBack}
        layer={layer}
        openLayer={openLayer}
        closeLayer={closeLayer}
        period={{ month: selectedMonth, year: selectedYear }}
        onPeriodChange={(next) => navigate(route.path, { period: next, replace: true })}
        currentUser={currentUser}
        projects={projects}
        activeProjectId={activeProjectId}
        activeProjectName={activeProject?.name}
        onSelectProject={selectProject}
        onNewProject={() => { closeLayer(); setShowProjectModal(true); }}
        themePref={themePref}
        onThemeChange={setThemePref}
        onLogout={() => { closeLayer(); handleLogout(); }}
        invites={invites}
        notifications={notifications}
        onAcceptInvite={once((invite) => `invite:${invite.id}`, handleAcceptInvite)}
        onRejectInvite={once((inviteId) => `invite:${inviteId}`, handleRejectInvite)}
        onMarkAllRead={handleMarkAllRead}
        onAddTransaction={openNewTransaction}
        onOpenAssistant={() => openLayer('assistant')}
        banner={(
          <>
            <EmailVerificationNotice
              onVerified={() => getInvitesByEmail(currentUser.email).then(setInvites).catch(console.error)}
            />
            {loadError ? (
              <div className="notice notice--error notice--inline" role="alert">
                <span>Não foi possível carregar os seus dados. Verifique a conexão.</span>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setReloadKey((k) => k + 1)}>Tentar de novo</button>
              </div>
            ) : null}
            {loading && slowLoad ? (
              <div className="notice notice--info notice--inline" role="status">
                <span>Está demorando mais que o normal.</span>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setReloadKey((k) => k + 1)}>Tentar de novo</button>
              </div>
            ) : null}
          </>
        )}
      >
        {loading && view !== 'import' ? (
          <div className="skeleton" aria-busy="true">
            <span className="sr-only" role="status">Carregando…</span>
            <div /><div /><div />
          </div>
        ) : (<>
        {view === 'account' && (
          <UserSettingsView currentUser={currentUser} onSaveUsername={handleSaveOwnUsername} onChangePassword={once('password', handleChangePassword)} />
        )}

        {view === 'categories' && (
          <CategoriesView
            customCategories={customCategories}
            onRemove={once((name) => `category:${name}`, handleRemoveCustomCategory)}
            newCatName={newCatName}
            setNewCatName={setNewCatName}
            newCatType={newCatType}
            setNewCatType={setNewCatType}
            newCatClassification={newCatClassification}
            setNewCatClassification={setNewCatClassification}
            onAdd={once('category', handleAddCustomCategory)}
            saving={catSaving}
          />
        )}

        {view === 'project' && projectSettingsId === activeProjectId && (
          <ProjectSettingsView
            project={projects.find((p) => p.id === projectSettingsId)}
            currentUser={currentUser}
            renameProjectValue={renameProjectValue}
            projectTypeValue={projectTypeInput}
            familyConfigValue={familyConfigInput}
            inviteEmailInput={inviteEmailInput}
            inviteRoleInput={inviteRoleInput}
            inviteSending={inviteSending}
            canManageProject={canManageProject}
            canLeaveProject={caps.canLeaveProject}
            onLeaveProject={async () => {
              const proj = activeProject;
              if (!proj || !caps.canLeaveProject) return;
              const choice = await askChoice({
                title: 'Sair do projeto?',
                message: `Você deixa de ver ${proj.name}. Os lançamentos que você registrou continuam no projeto. Para voltar, o dono precisa enviar um novo convite.`,
                options: [{ id: 'leave', label: 'Sair do projeto', danger: true }],
              });
              if (choice !== 'leave') return;
              try {
                await leaveProject(proj.id);
              } catch (err) {
                console.error('Erro ao sair do projeto:', err);
                notifyError('Não foi possível sair do projeto. Tente de novo.');
                return;
              }
              // Nothing from the project stays cached in this tab.
              invalidateScopeCache(getScopeKey(currentUser.uid, proj.id));
              clearRecurringRootsCache();
              setActiveProjectId(null);
              navigate('/inicio', { replace: true });
              setProjects((prev) => prev.filter((p) => p.id !== proj.id));
              notify(`Você saiu do projeto ${proj.name}.`);
            }}
            onRenameValueChange={setRenameProjectValue}
            onProjectTypeChange={setProjectTypeInput}
            onFamilyConfigChange={(patch) => setFamilyConfigInput((prev) => ({ ...prev, ...patch }))}
            onSaveProjectType={() => {
              const proj = projects.find((p) => p.id === projectSettingsId);
              if (!proj || !canManageProject) return;
              const payload = { projectType: projectTypeInput };
              if (projectTypeInput === 'family') {
                payload.familyConfig = { ...DEFAULT_FAMILY_CONFIG, ...familyConfigInput };
              }
              updateProject(proj.id, payload)
                .then(() => {
                  setProjects((prev) => prev.map((p) => (p.id === proj.id ? { ...p, ...payload } : p)));
                  notify('Tipo do projeto atualizado.');
                })
                .catch(() => notifyError('Não foi possível salvar o tipo do projeto.'));
            }}
            onSaveName={() => {
              const proj = projects.find((p) => p.id === projectSettingsId);
              if (!proj || !renameProjectValue.trim()) return;
              updateProject(proj.id, { name: renameProjectValue.trim() })
                .then(() => {
                  setProjects((prev) => prev.map((p) => (p.id === proj.id ? { ...p, name: renameProjectValue.trim() } : p)));
                })
                .catch(() => notifyError('Não foi possível renomear o projeto.'));
            }}
            onSaveCollaboratorName={(uid, val) => {
              const proj = projects.find((p) => p.id === projectSettingsId);
              if (!proj) return;
              const namesMap = proj.collaboratorNames || {};
              updateProject(proj.id, { collaboratorNames: { ...namesMap, [uid]: val } })
                .then(() => {
                  setProjects((prev) => prev.map((p) => (p.id === proj.id ? { ...p, collaboratorNames: { ...(p.collaboratorNames || {}), [uid]: val } } : p)));
                })
                .catch(() => notifyError('Não foi possível salvar o nome da pessoa.'));
            }}
            onUpdateCollaboratorRole={(uid, newRole) => {
              const proj = projects.find((p) => p.id === projectSettingsId);
              if (!proj) return;
              const rolesMap = proj.collaboratorRoles || {};
              updateProject(proj.id, { collaboratorRoles: { ...rolesMap, [uid]: newRole } })
                .then(() => {
                  setProjects((prev) => prev.map((p) => (p.id === proj.id ? { ...p, collaboratorRoles: { ...(p.collaboratorRoles || {}), [uid]: newRole } } : p)));
                })
                .catch(() => notifyError('Não foi possível mudar o papel.'));
            }}
            onRemoveCollaborator={(uid) => {
              const proj = projects.find((p) => p.id === projectSettingsId);
              if (!proj) return;
              const rolesMap = proj.collaboratorRoles || {};
              const namesMap = proj.collaboratorNames || {};
              if (!window.confirm(`Remover ${namesMap[uid] || 'este participante'} do projeto? Ele perde o acesso aos dados.`)) return;
              const { [uid]: _, ...restRoles } = rolesMap;
              const { [uid]: __, ...restNames } = namesMap;
              const newCollabs = (proj.collaborators || []).filter((id) => id !== uid);
              removeCollaborator(proj.id, uid)
                .then(() => {
                  setProjects((prev) => prev.map((p) => (p.id === proj.id ? { ...p, collaborators: newCollabs, collaboratorRoles: restRoles, collaboratorNames: restNames } : p)));
                })
                .catch(() => notifyError('Não foi possível remover a pessoa.'));
            }}
            onInviteEmailChange={setInviteEmailInput}
            onInviteRoleChange={setInviteRoleInput}
            onSendInvite={once('invite', () => {
              const proj = projects.find((p) => p.id === projectSettingsId);
              if (!proj || !inviteEmailInput.trim()) return;
              const email = inviteEmailInput.trim();
              setInviteSending(true);
              return createInvite(proj.id, proj.name, email, inviteRoleInput)
                .then(() => {
                  setInviteEmailInput('');
                  recordActivityRef.current(ACTIVITY_TYPES.INVITE_SENT, proj.id, {
                    toEmail: email,
                    projectName: proj.name,
                  }, proj.id);
                  notify('Convite enviado.');
                })
                .catch(() => notifyError('Não foi possível enviar o convite. Confira o e-mail e tente de novo.'))
                .finally(() => setInviteSending(false));
            })}
            onDeleteProject={() => {
              const proj = projects.find((p) => p.id === projectSettingsId);
              if (proj) setProjectToDelete({ id: proj.id, name: proj.name });
            }}
            onBack={() => navigate('/inicio')}
          />
        )}

        {view === 'hub' && (
          <HubView
            balance={balance}
            totalIncome={totalIncome}
            totalExpense={totalExpense}
            monthLabel={monthLabel}
            filteredTransactions={filteredTransactions}
            transactions={transactions}
            creditCards={creditCards}
            tasks={tasks}
            invites={invites}
            getCategoryBudgetInfo={getCategoryBudgetInfoForCat}
            hasProject={Boolean(activeProjectId)}
            activeProjectId={activeProjectId}
            currentUserId={currentUser.uid}
            canAdd={caps.canAdd}
            navigate={navigate}
            onOpen={openTransactionForEdit}
            onAdd={openNewTransaction}
            onOpenBell={() => openLayer('bell')}
          />
        )}

        {view === 'transactions' && (
          <TransactionListView
            transactions={filteredTransactions}
            creditCards={creditCards}
            monthLabel={monthLabel}
            canAdd={caps.canAdd}
            canDelete={caps.canDelete}
            navigate={navigate}
            onOpen={openTransactionForEdit}
            onDelete={once((id) => `delete:${id}`, handleDelete)}
            onAdd={openNewTransaction}
            onExportCSV={exportToCSV}
          />
        )}

        {view === 'cashflow' && (
          <CashFlowForecastView
            transactions={transactions}
            creditCards={creditCards}
            formatMoney={formatMoney}
            chartTheme={chartTheme}
            chartTooltipStyle={chartTooltipStyle}
            activeProjectId={activeProjectId}
          />
        )}

        {view === 'comparison' && (
          <PeriodComparisonView
            transactions={transactions}
            budgets={budgets}
            expenseCategories={expenseCategories}
            customCategories={customCategories}
            creditCards={creditCards}
            tasks={tasks}
            formatMoney={formatMoney}
            chartTheme={chartTheme}
            chartTooltipStyle={chartTooltipStyle}
            selectedMonth={selectedMonth}
            selectedYear={selectedYear}
            activeProjectId={activeProjectId}
          />
        )}
        {view === 'comparison' && (
          <AnalysisExtras monthlyEvolutionData={monthlyEvolutionData} ruleStats={ruleStats} chartTheme={chartTheme} chartTooltipStyle={chartTooltipStyle} />
        )}

        {view === 'leaks' && (
          <FinancialLeaksView
            transactions={transactions}
            formatMoney={formatMoney}
            selectedMonth={selectedMonth}
            selectedYear={selectedYear}
            activeProjectId={activeProjectId}
          />
        )}

        {view === 'simulator' && (
          <SavingsSimulatorView
            transactions={transactions}
            expenseCategories={expenseCategories}
            totalIncome={totalIncome}
            totalExpense={totalExpense}
            currentUser={currentUser}
            activeProjectId={activeProjectId}
            formatMoney={formatMoney}
            canSave={caps.canSaveScenario}
          />
        )}

        {view === 'family' && (
          <FamilyModeView
            activeProject={activeProject}
            currentUser={currentUser}
            filteredTransactions={filteredTransactions}
            transactions={transactions}
            budgets={budgets}
            expenseCategories={expenseCategories}
            tasks={tasks}
            formatMoney={formatMoney}
            selectedMonth={selectedMonth}
            selectedYear={selectedYear}
            onOpenTasks={() => navigate('/planejar/tarefas')}
          />
        )}

       
        {(view === 'budgets' || view === 'cards') && (
          <BudgetsView
            budgetsSubTab={view === 'cards' ? 'cards' : 'categories'}
            expenseCategories={expenseCategories}
            filteredTransactions={filteredTransactions}
            formatMoney={formatMoney}
            getCategoryBudgetInfo={getCategoryBudgetInfoForCat}
            getCatFill={getCatFill}
            getCatTrack={getCatTrack}
            onBudgetChange={handleBudgetChange}
            creditCards={creditCards}
            transactions={transactions}
            getCardInvoiceStats={getCardInvoiceStatsForCard}
            onDeleteCreditCard={once((id) => `card:${id}`, handleDeleteCreditCard)}
            newCardName={newCardName}
            newCardLimit={newCardLimit}
            newCardClosingDay={newCardClosingDay}
            newCardDueDay={newCardDueDay}
            cardSavingActive={cardSavingActive}
            onNewCardNameChange={setNewCardName}
            onNewCardLimitChange={setNewCardLimit}
            onNewCardClosingDayChange={setNewCardClosingDay}
            onNewCardDueDayChange={setNewCardDueDay}
            onCreateCreditCard={once('card', handleCreateCreditCard)}
            onTaskMoneyInput={handleTaskMoneyInput}
            canEdit={caps.canEditBudgets}
          />
        )}

        {view === 'import' && (
          <Suspense fallback={<main className="main-content"><div className="card" style={{ padding: '2rem', textAlign: 'center' }}>Carregando importação…</div></main>}>
            <ImportHubView
              tab={route.importTab}
              navigate={navigate}
              currentUser={currentUser}
              activeProjectId={activeProjectId}
              activeProject={activeProject}
              transactions={transactions}
              expenseCategories={expenseCategories}
              incomeCategories={incomeCategories}
              customCategories={customCategories}
              canAddToProject={canAddToProject}
              canDeleteInProject={canDeleteInProject}
              onImportTransactionsBatch={handleStatementImportBatch}
              fetchTransactionsForImportWindow={fetchTransactionsForImportWindow}
              onImportBatchComplete={handleImportBatchComplete}
              onUndoImport={handleUndoImport}
              onSaveInvoice={handleSaveInvoice}
              formatMoney={formatMoney}
              selectedMonth={selectedMonth}
              selectedYear={selectedYear}
            />
          </Suspense>
        )}

        {view === 'tasks' && (
          <TasksView
            activeProjectId={activeProjectId}
            canAddToProject={canAddToProject}
            canDeleteInProject={canDeleteInProject}
            tasks={tasks}
            tasksLoading={tasksLoading}
            tasksTab={tasksTab}
            tasksSort={tasksSort}
            sortedAndFilteredTasks={sortedAndFilteredTasks}
            formatMoney={formatMoney}
            onTasksTabChange={setTasksTab}
            onTasksSortChange={setTasksSort}
            onOpenTaskModal={openTaskModal}
            onToggleTaskComplete={once((task) => `task:${task.id}`, handleToggleTaskComplete)}
            onOpenPaymentModal={openPaymentModal}
            onDeleteTask={once((id) => `task:${id}`, handleDeleteTask)}
          />
        )}

        {view === 'calendar' && (
          <FinancialCalendarView
            transactions={transactions}
            creditCards={creditCards}
            tasks={tasks}
            currentUser={currentUser}
            activeProjectId={activeProjectId}
            formatMoney={formatMoney}
            canAddToProject={canAddToProject}
            onOpenTransactionForDate={openTransactionDrawerForDate}
            onOpenTaskModal={openTaskModal}
            onOpenCardDetails={openCardDetails}
            month={selectedMonth}
            year={selectedYear}
          />
        )}

        {view === 'subscriptions' && (
          <SubscriptionsView
            transactions={transactions}
            currentUser={currentUser}
            activeProjectId={activeProjectId}
            formatMoney={formatMoney}
            canManageProject={caps.canEditSubscriptions}
            customCategories={customCategories}
          />
        )}

        {view === 'activity' && (
          <ActivityFeedView
            currentUser={currentUser}
            activeProjectId={activeProjectId}
            activeProject={activeProject}
          />
        )}
        </>)}
      </MainShell>

      {layer === 'assistant' && caps.canUseAssistant ? <ChatAssistant {...chatAssistant} handleChatConfirm={once('chat', chatAssistant.handleChatConfirm)} onClose={closeLayer} /> : null}
      <Notices />

      {FirestoreUsageDebugPanel ? (
        <Suspense fallback={null}>
          <FirestoreUsageDebugPanel />
        </Suspense>
      ) : null}

      {layer === 'budget' ? (
      <BudgetModal
        open={layer === 'budget'}
        categoryName={activeBudgetCat}
        value={budgetInputValue}
        onValueChange={setBudgetInputValue}
        onClose={() => closeLayer()}
        onConfirm={once('budget', handleConfirmBudget)}
      />
      ) : null}

      {layer === 'tx' ? (
      <TransactionDrawer
        open
        readOnly={!caps.canEditTransactions}
        error={formError}
        onDelete={caps.canDelete && editingTransactionId ? () => { const id = editingTransactionId; closeTransactionDrawer(); handleDelete(id); } : undefined}
        onClose={closeTransactionDrawer}
        onSubmit={once('tx', async (e) => { setTxSaving(true); try { await handleSaveTransaction(e); } finally { setTxSaving(false); } })}
        saving={txSaving}
        isEdit={!!editingTransactionId}
        transactionDate={transactionDate}
        setTransactionDate={setTransactionDate}
        description={description}
        setDescription={setDescription}
        amount={amount}
        handleAmountChange={handleAmountChange}
        type={type}
        setType={setType}
        category={category}
        setCategory={setCategory}
        isRecurring={isRecurring}
        setIsRecurring={setIsRecurring}
        isInstallment={isInstallment}
        setIsInstallment={setIsInstallment}
        installmentTotal={installmentTotal}
        setInstallmentTotal={setInstallmentTotal}
        installmentCurrent={installmentCurrent}
        setInstallmentCurrent={setInstallmentCurrent}
        paymentMethod={paymentMethod}
        setPaymentMethod={setPaymentMethod}
        selectedCardId={selectedCardId}
        setSelectedCardId={setSelectedCardId}
        expenseCategories={expenseCategories}
        incomeCategories={incomeCategories}
        creditCards={creditCards}
      />
      ) : null}

      <ProjectModal
        open={showProjectModal}
        projectName={newProjectName}
        projectType={newProjectType}
        onProjectNameChange={setNewProjectName}
        onProjectTypeChange={setNewProjectType}
        onClose={() => setShowProjectModal(false)}
        onConfirm={once('project', handleCreateProject)}
      />

      <ChoiceModal
        request={choiceRequest}
        onChoose={resolveChoice}
        onCancel={() => resolveChoice(null)}
      />

      <DeleteProjectModal
        project={projectToDelete}
        onClose={() => setProjectToDelete(null)}
        onConfirm={once('delete-project', handleConfirmDeleteProject)}
      />

      {layer === 'task' ? (
      <TaskModal
        open={layer === 'task'}
        isEdit={!!taskEditId}
        title={taskTitleInput}
        type={taskTypeInput}
        metaValue={taskMetaValueInput}
        parcelaValue={taskParcelaValueInput}
        parcelas={taskParcelasInput}
        parcelasPaid={taskParcelasPaidInput}
        saving={taskSaving}
        comments={editingTask?.comments || []}
        commentInput={taskCommentInput}
        commentSaving={taskCommentSaving}
        canAddComments={canAddToProject}
        currentUserId={currentUser?.uid}
        onCommentInputChange={setTaskCommentInput}
        onAddComment={once('comment', handleAddTaskComment)}
        onTitleChange={setTaskTitleInput}
        onTypeChange={setTaskTypeInput}
        onMetaValueChange={setTaskMetaValueInput}
        onParcelaValueChange={setTaskParcelaValueInput}
        onParcelasChange={setTaskParcelasInput}
        onParcelasPaidChange={setTaskParcelasPaidInput}
        onMoneyInput={handleTaskMoneyInput}
        onClose={closeTaskModal}
        onSave={once('task', handleSaveTask)}
      />
      ) : null}

      {layer === 'payment' ? (
      <PaymentModal
        open={layer === 'payment'}
        task={taskToPay}
        mode={paymentMode}
        amountInput={paymentAmountInput}
        parcelasInput={paymentParcelasInput}
        saving={paymentSaving}
        onModeChange={setPaymentMode}
        onAmountChange={setPaymentAmountInput}
        onParcelasInputChange={setPaymentParcelasInput}
        onMoneyInput={handleTaskMoneyInput}
        onClose={closePaymentModal}
        onConfirm={once('payment', handleAddPayment)}
      />
      ) : null}
    </>
  );
}

export default function AppWrapper() {
  return (
    <ErrorBoundary>
       <App />
    </ErrorBoundary>
  )
}
