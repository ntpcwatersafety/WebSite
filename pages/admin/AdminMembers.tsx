import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Check, Plus, Pencil, Trash2, Save, X, Download, Upload,
  RefreshCw, Search, FileSpreadsheet, ChevronUp, ChevronDown, ChevronsUpDown,
} from 'lucide-react';
import { MemberIdentity, MemberProfile, MemberYearRecord } from '../../types';
import {
  adminCreateMember,
  adminDeleteMember,
  adminSetYearField,
  adminUpdateMember,
  getAllMembers,
} from '../../services/memberService';
import MemberDatePicker from '../../components/MemberDatePicker';
import { TAIWAN_DISTRICTS } from '../../services/memberService';
import { useToast } from '../../contexts/ToastContext';

// ── 常數對照 ──────────────────────────────────────────────────
const IDENTITY_LABEL: Record<MemberIdentity, string> = {
  coach:  '教練',
  team:   '隊員',
  member: '會員',
  new:    '新入會',
};

const IDENTITY_OPTIONS: { value: MemberIdentity; label: string }[] = [
  { value: 'coach',  label: '教練' },
  { value: 'team',   label: '隊員（具有本會救生員證）' },
  { value: 'member', label: '會員（尚未具有本會救生員證）' },
  { value: 'new',    label: '新入會（首次繳交入會費及會員費）' },
];

const IDENTITY_FROM_LABEL: Record<string, MemberIdentity> = {
  '教練': 'coach', '隊員': 'team', '會員': 'member', '新入會': 'new',
};

const EXCEL_HEADERS = [
  'Email', '姓名', '行動電話', '縣市', '區域', '詳細地址',
  '身分證字號', '生日(民國)', '身分', '教練證年份(民國)',
  '緊急聯絡人', '緊急聯絡人電話', '關係',
];

// ── 年度會費／會員禮 ──────────────────────────────────────────
const CURRENT_ROC_YEAR = new Date().getFullYear() - 1911;
const FIRST_RECORD_YEAR = 116;
const EMPTY_YEAR_RECORD: MemberYearRecord = { feePaid: false, giftReceived: false };

const getYearRecord = (m: MemberProfile, year: string): MemberYearRecord =>
  ({ ...EMPTY_YEAR_RECORD, ...m.yearlyRecords?.[year] });

// 116 年起到下年度（每年 1/1 自動增加），加上資料中已有紀錄的其他年度
const getRecordYears = (members: MemberProfile[]): string[] => {
  const years = new Set<string>();
  for (let y = FIRST_RECORD_YEAR; y <= CURRENT_ROC_YEAR + 1; y++) years.add(String(y));
  members.forEach(m => Object.keys(m.yearlyRecords || {}).forEach(y => years.add(y)));
  return [...years].sort((a, b) => Number(a) - Number(b));
};

// 新欄位一律接在原有欄位之後，舊的 Excel 檔仍可匯入
const MEMBER_NO_HEADER = '會員編號';
const getExcelHeaders = (years: string[]) => [
  ...EXCEL_HEADERS, MEMBER_NO_HEADER,
  ...years.flatMap(y => [`${y}年度會費`, `${y}年度會員禮`]),
];

const RELATION_OPTIONS = ['父母', '配偶', '子女', '兄弟姊妹', '朋友', '同事', '其他'];

// ── 空白 form ─────────────────────────────────────────────────
const emptyProfile = (): MemberProfile => ({
  memberNo: '', yearlyRecords: {},
  email: '', name: '', phone: '',
  addressCounty: '', addressDistrict: '', addressDetail: '',
  idNumber: '', birthDate: '', identity: 'member', coachCertYear: '',
  emergencyContactName: '', emergencyContactPhone: '', emergencyContactRelation: '',
});

// ── Excel 範本下載 ────────────────────────────────────────────
const downloadTemplate = (years: string[]) => {
  const headers = getExcelHeaders(years);
  const exampleRow = [
    'example@email.com', '王小明', '0912345678', '新北市', '板橋區', '中山路一段1號',
    'A123456789', '800101', '會員', '',
    '王大明', '0987654321', '父母',
    '', ...years.flatMap(() => ['未繳', '未領取']),
  ];
  const ws = XLSX.utils.aoa_to_sheet([headers, exampleRow]);
  ws['!cols'] = headers.map(() => ({ wch: 18 }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '會員資料');
  const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a'); a.href = url; a.download = '會員資料匯入範本.xlsx';
  document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
};

// ── Excel 匯出 ────────────────────────────────────────────────
const exportToExcel = (members: MemberProfile[], years: string[]) => {
  const headers = getExcelHeaders(years);
  const rows = members.map(m => [
    m.email, m.name, m.phone,
    m.addressCounty, m.addressDistrict, m.addressDetail,
    m.idNumber, m.birthDate,
    IDENTITY_LABEL[m.identity] || m.identity,
    m.coachCertYear,
    m.emergencyContactName, m.emergencyContactPhone, m.emergencyContactRelation,
    m.memberNo || '',
    ...years.flatMap(y => {
      const r = getYearRecord(m, y);
      return [r.feePaid ? '已繳' : '未繳', r.giftReceived ? '已領取' : '未領取'];
    }),
  ]);
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  ws['!cols'] = headers.map(() => ({ wch: 18 }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '會員資料');
  const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const dateTag = new Date().toISOString().slice(0, 10);
  const a = document.createElement('a'); a.href = url; a.download = `會員資料_${dateTag}.xlsx`;
  document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
};

// ── row → MemberProfile ───────────────────────────────────────
// 前 13 欄依位置讀取；舊檔第 14、15 欄（紀念品，已停用）會略過
const rowToImportProfile = (row: any[]): MemberProfile => ({
  email: String(row[0] || '').trim().toLowerCase(),
  name: String(row[1] || '').trim(),
  phone: String(row[2] || '').trim(),
  addressCounty: String(row[3] || '').trim(),
  addressDistrict: String(row[4] || '').trim(),
  addressDetail: String(row[5] || '').trim(),
  idNumber: String(row[6] || '').trim().toUpperCase(),
  birthDate: String(row[7] || '').trim().replace(/\D/g, ''),
  identity: IDENTITY_FROM_LABEL[String(row[8] || '').trim()] || 'member',
  coachCertYear: String(row[9] || '').trim().replace(/\D/g, ''),
  emergencyContactName: String(row[10] || '').trim(),
  emergencyContactPhone: String(row[11] || '').trim().replace(/\D/g, ''),
  emergencyContactRelation: String(row[12] || '').trim(),
});

// 會員編號與年度欄位依標題名稱讀取；沒有該欄或儲存格空白時保留原值
const readExtraColumns = (
  headers: string[], row: any[], existing?: MemberProfile,
): Pick<MemberProfile, 'memberNo' | 'yearlyRecords'> => {
  let memberNo = existing?.memberNo || '';
  const yearlyRecords = { ...existing?.yearlyRecords };
  headers.forEach((header, i) => {
    const value = String(row[i] ?? '').trim();
    if (!value) return;
    if (header === MEMBER_NO_HEADER) { memberNo = value; return; }
    const match = header.match(/^(\d{2,3})年度(會費|會員禮)$/);
    if (!match) return;
    const [, year, kind] = match;
    const isFee = kind === '會費';
    const yes = isFee ? '已繳' : '已領取';
    const no = isFee ? '未繳' : '未領取';
    if (value !== yes && value !== no) return;
    // 原本沒有紀錄又填「未」時不必建立空紀錄
    if (value === no && !yearlyRecords[year]) return;
    yearlyRecords[year] = {
      ...EMPTY_YEAR_RECORD, ...yearlyRecords[year],
      [isFee ? 'feePaid' : 'giftReceived']: value === yes,
    };
  });
  return { memberNo, yearlyRecords };
};

// ── 完整資料（唯讀）───────────────────────────────────────────
const MemberDetail: React.FC<{
  member: MemberProfile;
  years: string[];
  /** 快速按鈕對應的年度（上方選單所選） */
  activeYear: string;
  savingYear: boolean;
  onToggleYear: (field: keyof MemberYearRecord) => void;
  onEdit: () => void;
}> = ({ member: m, years, activeYear, savingYear, onToggleYear, onEdit }) => {
  const activeRecord = getYearRecord(m, activeYear);
  const fields: [string, string | undefined][] = [
    ['會員編號', m.memberNo],
    ['姓名', m.name],
    ['Email', m.email],
    ['行動電話', m.phone],
    ['身分證字號', m.idNumber],
    ['生日（民國）', m.birthDate],
    ['地址', `${m.addressCounty}${m.addressDistrict}${m.addressDetail}`],
    ['身分', IDENTITY_LABEL[m.identity] || m.identity],
    ['教練證年份（民國）', m.coachCertYear],
    ['緊急聯絡人', m.emergencyContactName],
    ['緊急聯絡人電話', m.emergencyContactPhone],
    ['關係', m.emergencyContactRelation],
  ];
  return (
    <div className="mb-6 rounded-xl border border-slate-200 bg-slate-50 p-5">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-semibold text-gray-800">會員資料</h3>
        <button onClick={onEdit} title="編輯" className="rounded p-1.5 text-blue-600 hover:bg-blue-100">
          <Pencil size={16} />
        </button>
      </div>
      <dl className="grid gap-3 md:grid-cols-3">
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs font-medium text-gray-500">{label}</dt>
            <dd className="break-words text-sm text-gray-900">{value || '—'}</dd>
          </div>
        ))}
      </dl>
      {m.yearlyRecords && (
        <div className="mt-4 flex flex-wrap items-end justify-between gap-3 border-t border-slate-200 pt-3">
          <div>
          <p className="mb-2 text-xs font-medium text-gray-500">年度紀錄</p>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {years.map(y => {
              const r = getYearRecord(m, y);
              return (
                <div key={y} className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-medium">{y}年</span>
                  <StatusBadge on={r.feePaid}>{r.feePaid ? '已繳會費' : '未繳會費'}</StatusBadge>
                  <StatusBadge on={r.giftReceived}>{r.giftReceived ? '已領會員禮' : '未領會員禮'}</StatusBadge>
                </div>
              );
            })}
          </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-gray-700">{activeYear}年</span>
            {([['feePaid', '已繳費'], ['giftReceived', '已領取會員禮']] as const).map(([field, label]) => {
              const on = activeRecord[field];
              return (
                <button key={field} type="button" disabled={savingYear} aria-pressed={on} onClick={() => onToggleYear(field)}
                  className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm disabled:opacity-50 ${on
                    ? 'border-green-600 bg-green-600 text-white hover:bg-green-700'
                    : 'border-blue-600 bg-blue-600 text-white hover:bg-blue-700'}`}>
                  {on && <Check size={15} />}{label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

const StatusBadge: React.FC<{ on: boolean; children: React.ReactNode }> = ({ on, children }) => (
  <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs ${on ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
    {children}
  </span>
);

// ── 主元件 ────────────────────────────────────────────────────
const AdminMembers: React.FC = () => {
  const { showToast } = useToast();
  const [members, setMembers] = useState<MemberProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState('');
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestIndex, setSuggestIndex] = useState(-1);
  const [filterYear, setFilterYear] = useState(String(Math.max(CURRENT_ROC_YEAR, FIRST_RECORD_YEAR)));
  const [filterFeePaid, setFilterFeePaid] = useState(false);
  const [filterGiftReceived, setFilterGiftReceived] = useState(false);
  const [editorMode, setEditorMode] = useState<'add' | 'edit' | null>(null);
  const [draft, setDraft] = useState<MemberProfile>(emptyProfile());
  const [initPassword, setInitPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [savingYear, setSavingYear] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [sortKey, setSortKey] = useState<keyof MemberProfile | ''>('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const handleSort = (key: keyof MemberProfile) => {
    if (sortKey === key) {
      setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setMembers(await getAllMembers());
    } catch (err: any) {
      showToast(err.message || '載入失敗', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => { load(); }, [load]);

  // 資料庫是否已新增會員編號／年度紀錄欄位（見 docs/MEMBER_SQL.md）
  const schemaReady = members.every(m => m.memberNo !== undefined && m.yearlyRecords !== undefined);
  const recordYears = getRecordYears(members);

  const kw = keyword.trim().toLowerCase();
  const yearFiltered = members.filter(m => {
    const record = getYearRecord(m, filterYear);
    return (!filterFeePaid || record.feePaid) && (!filterGiftReceived || record.giftReceived);
  });
  const filtered = yearFiltered.filter(m => {
    if (!kw) return true;
    return (
      (m.memberNo || '').toLowerCase().includes(kw) ||
      m.name.toLowerCase().includes(kw) ||
      m.email.toLowerCase().includes(kw) ||
      m.phone.includes(kw) ||
      m.idNumber.toLowerCase().includes(kw)
    );
  });

  // 姓名自動選單：同名只列一次，已輸入完整姓名且沒有其他選項時不顯示
  const suggestions: string[] = kw
    ? [...new Set<string>(yearFiltered.map(m => m.name))].filter(n => n.toLowerCase().includes(kw))
    : [];
  const showSuggestions = suggestOpen && suggestions.length > 0
    && !(suggestions.length === 1 && suggestions[0].toLowerCase() === kw);

  const pickSuggestion = (name: string) => {
    setKeyword(name);
    setSuggestOpen(false);
    setSuggestIndex(-1);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // 注音等輸入法選字中，方向鍵與 Enter 交給輸入法
    if (e.nativeEvent.isComposing || !showSuggestions) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = suggestions.length;
      setSuggestIndex(i => e.key === 'ArrowDown' ? (i + 1) % n : (i <= 0 ? n - 1 : i - 1));
    } else if (e.key === 'Enter' && suggestions[suggestIndex]) {
      e.preventDefault();
      pickSuggestion(suggestions[suggestIndex]);
    } else if (e.key === 'Escape') {
      setSuggestOpen(false);
    }
  };

  const isSearching = !!kw || filterFeePaid || filterGiftReceived;
  const onlyMatch = isSearching && filtered.length === 1 ? filtered[0] : null;

  const sorted = sortKey
    ? [...filtered].sort((a, b) => {
        const av = String((a as any)[sortKey] ?? '');
        const bv = String((b as any)[sortKey] ?? '');
        const diff = av.localeCompare(bv, 'zh-TW', { numeric: sortKey === 'memberNo' });
        return sortDir === 'asc' ? diff : -diff;
      })
    : filtered;

  const setField = <K extends keyof MemberProfile>(k: K, v: MemberProfile[K]) =>
    setDraft(prev => ({ ...prev, [k]: v }));

  const setYearField = (year: string, field: keyof MemberYearRecord, checked: boolean) =>
    setDraft(prev => ({
      ...prev,
      yearlyRecords: { ...prev.yearlyRecords, [year]: { ...getYearRecord(prev, year), [field]: checked } },
    }));

  const openAdd = () => {
    setDraft(schemaReady ? emptyProfile() : { ...emptyProfile(), memberNo: undefined, yearlyRecords: undefined });
    setInitPassword('');
    setEditorMode('add');
  };

  const openEdit = (m: MemberProfile) => {
    setDraft({ ...m });
    setInitPassword('');
    setEditorMode('edit');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.email.trim()) { showToast('請填寫 Email', 'error'); return; }
    if (!draft.name.trim()) { showToast('請填寫姓名', 'error'); return; }
    setSaving(true);
    try {
      if (editorMode === 'add') {
        const pwd = initPassword.trim() || Math.random().toString(36).slice(2, 10);
        await adminCreateMember(draft, pwd);
        showToast('會員已新增', 'success');
      } else {
        await adminUpdateMember(draft.id!, draft);
        showToast('會員資料已更新', 'success');
      }
      setEditorMode(null);
      load();
    } catch (err: any) {
      showToast(err.message || '儲存失敗', 'error');
    } finally {
      setSaving(false);
    }
  };

  // 完整資料卡的快速按鈕：點選即存檔；取消時先確認，避免誤按
  const handleToggleYear = async (m: MemberProfile, field: keyof MemberYearRecord) => {
    const value = !getYearRecord(m, filterYear)[field];
    const label = `${filterYear}年「${field === 'feePaid' ? '已繳費' : '已領取會員禮'}」`;
    if (!value && !window.confirm(`確定要取消「${m.name}」的 ${label}？`)) return;
    setSavingYear(true);
    try {
      const yearlyRecords = await adminSetYearField(m.id!, filterYear, field, value);
      setMembers(prev => prev.map(x => x.id === m.id ? { ...x, yearlyRecords } : x));
      showToast(`${m.name}：${value ? '已登記' : '已取消'} ${label}`, 'success');
    } catch (err: any) {
      showToast(err.message || '儲存失敗', 'error');
    } finally {
      setSavingYear(false);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!window.confirm(`確定要刪除會員「${name}」？此操作無法復原。`)) return;
    setDeletingId(id);
    try {
      await adminDeleteMember(id);
      setMembers(prev => prev.filter(m => m.id !== id));
      showToast('會員已刪除', 'success');
    } catch (err: any) {
      showToast(err.message || '刪除失敗', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setImporting(true);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1 });
      const headers = Array.from(rows[0] || [], h => String(h ?? '').trim());
      const dataRows = rows.slice(1).filter(r => r.some(c => c !== '' && c != null));

      let created = 0; let updated = 0; let errors = 0;
      for (const row of dataRows) {
        const profile = rowToImportProfile(row);
        if (!profile.email || !profile.name) { errors++; continue; }
        try {
          const existing = members.find(m => m.email === profile.email);
          if (schemaReady) Object.assign(profile, readExtraColumns(headers, row, existing));
          if (existing?.id) {
            await adminUpdateMember(existing.id, profile);
            updated++;
          } else {
            const pwd = Math.random().toString(36).slice(2, 10);
            await adminCreateMember(profile, pwd);
            created++;
          }
        } catch { errors++; }
      }
      showToast(`匯入完成：新增 ${created} 筆、更新 ${updated} 筆${errors ? `、失敗 ${errors} 筆` : ''}`, errors ? 'error' : 'success');
      load();
    } catch (err: any) {
      showToast(err.message || '匯入失敗', 'error');
    } finally {
      setImporting(false);
    }
  };

  const districts = draft.addressCounty ? (TAIWAN_DISTRICTS[draft.addressCounty] || []) : [];
  const inputCls = 'w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-100';

  return (
    <div>
      {/* ── 標題列 ────────────────────────────── */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-gray-800">會員管理</h2>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => downloadTemplate(recordYears)} className="flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50">
            <FileSpreadsheet size={15} />範本下載
          </button>
          <button onClick={() => fileInputRef.current?.click()} disabled={importing}
            className="flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50 disabled:opacity-50">
            <Upload size={15} />{importing ? '匯入中...' : 'Excel 匯入'}
          </button>
          <input ref={fileInputRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={handleImport} />
          <button onClick={() => exportToExcel(filtered, recordYears)} disabled={filtered.length === 0}
            className="flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50 disabled:opacity-50">
            <Download size={15} />Excel 匯出
          </button>
          <button onClick={load} className="flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50">
            <RefreshCw size={15} />重新整理
          </button>
          <button onClick={openAdd} className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-700">
            <Plus size={15} />新增會員
          </button>
        </div>
      </div>

      {!loading && !schemaReady && (
        <p className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          「會員編號」與「年度紀錄」尚未啟用，請先到 Supabase 執行 docs/MEMBER_SQL.md 的新增欄位 SQL，再按「重新整理」。
        </p>
      )}

      {/* ── 搜尋 ──────────────────────────────── */}
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="relative w-full max-w-xs">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input value={keyword} autoComplete="off"
          role="combobox" aria-autocomplete="list" aria-expanded={showSuggestions} aria-controls="member-name-suggestions"
          aria-activedescendant={showSuggestions && suggestIndex >= 0 ? `member-name-${suggestIndex}` : undefined}
          onChange={e => { setKeyword(e.target.value); setSuggestOpen(true); setSuggestIndex(-1); }}
          onKeyDown={handleSearchKeyDown}
          onBlur={() => setSuggestOpen(false)}
          placeholder="搜尋會員編號、姓名、Email、電話…"
          className="w-full rounded-lg border border-slate-300 py-2 pl-8 pr-3 text-sm outline-none focus:border-cyan-500" />
        {showSuggestions && (
          <ul id="member-name-suggestions" role="listbox"
            className="absolute left-0 right-0 top-full z-50 mt-1 max-h-64 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
            {suggestions.map((name, i) => (
              <li key={name} id={`member-name-${i}`} role="option" aria-selected={i === suggestIndex}
                ref={el => { if (i === suggestIndex) el?.scrollIntoView({ block: 'nearest' }); }}
                onMouseDown={e => { e.preventDefault(); pickSuggestion(name); }}
                className={`cursor-pointer px-3 py-1.5 text-sm text-gray-800 hover:bg-blue-50 ${i === suggestIndex ? 'bg-blue-100' : ''}`}>
                {name}
              </li>
            ))}
          </ul>
        )}
      </div>
        <select value={filterYear} onChange={e => setFilterYear(e.target.value)} disabled={!schemaReady} aria-label="年度"
          className="rounded-lg border border-slate-300 px-2.5 py-2 text-sm outline-none focus:border-cyan-500 disabled:opacity-50">
          {recordYears.map(y => <option key={y} value={y}>{y}年度</option>)}
        </select>
        <label className="inline-flex items-center gap-1.5 text-sm text-gray-700">
          <input type="checkbox" checked={filterFeePaid} disabled={!schemaReady} onChange={e => setFilterFeePaid(e.target.checked)} />
          已繳年度會費
        </label>
        <label className="inline-flex items-center gap-1.5 text-sm text-gray-700">
          <input type="checkbox" checked={filterGiftReceived} disabled={!schemaReady} onChange={e => setFilterGiftReceived(e.target.checked)} />
          已領取會員禮
        </label>
      </div>

      {/* ── 新增/編輯表單 ─────────────────────── */}
      {editorMode && (
        <div className="mb-6 rounded-xl border border-blue-200 bg-blue-50 p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-semibold text-blue-800">{editorMode === 'add' ? '新增會員' : '編輯會員'}</h3>
            <button onClick={() => setEditorMode(null)} className="text-gray-400 hover:text-gray-600"><X size={18} /></button>
          </div>
          <form onSubmit={handleSave}>
            <div className="grid gap-3 md:grid-cols-3">
              {/* 會員編號 */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-gray-600">會員編號</label>
                <input value={draft.memberNo || ''} disabled={!schemaReady} onChange={e => setField('memberNo', e.target.value)}
                  className={`${inputCls} disabled:bg-gray-100`} placeholder="可留空" />
              </div>
              {/* Email */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-gray-600">Email *</label>
                <input required type="email" value={draft.email}
                  readOnly={editorMode === 'edit'}
                  onChange={e => setField('email', e.target.value)}
                  className={`${inputCls} ${editorMode === 'edit' ? 'bg-gray-100 cursor-not-allowed' : ''}`} />
              </div>
              {/* 初始密碼（新增時） */}
              {editorMode === 'add' && (
                <div className="space-y-1">
                  <label className="text-xs font-medium text-gray-600">初始密碼（空白自動產生）</label>
                  <input type="text" value={initPassword} onChange={e => setInitPassword(e.target.value)}
                    className={inputCls} placeholder="留空自動產生" />
                </div>
              )}
              {/* 姓名 */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-gray-600">姓名 *</label>
                <input required value={draft.name} onChange={e => setField('name', e.target.value)} className={inputCls} />
              </div>
              {/* 電話 */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-gray-600">行動電話</label>
                <input value={draft.phone} onChange={e => setField('phone', e.target.value.replace(/\D/g, ''))} maxLength={10} className={inputCls} placeholder="09xxxxxxxx" />
              </div>
              {/* 縣市 */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-gray-600">縣市</label>
                <select value={draft.addressCounty} onChange={e => { setField('addressCounty', e.target.value); setField('addressDistrict', ''); }} className={inputCls}>
                  <option value="">請選擇</option>
                  {Object.keys(TAIWAN_DISTRICTS).map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              {/* 區域 */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-gray-600">區域</label>
                <select value={draft.addressDistrict} onChange={e => setField('addressDistrict', e.target.value)} className={inputCls} disabled={!draft.addressCounty}>
                  <option value="">請選擇</option>
                  {districts.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              {/* 詳細地址 */}
              <div className="space-y-1 md:col-span-2">
                <label className="text-xs font-medium text-gray-600">詳細地址</label>
                <input value={draft.addressDetail} onChange={e => setField('addressDetail', e.target.value)} className={inputCls} placeholder="路、街、巷、弄、號" />
              </div>
              {/* 身分證 */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-gray-600">身分證字號</label>
                <input value={draft.idNumber} onChange={e => setField('idNumber', e.target.value.toUpperCase())} maxLength={10} className={inputCls} placeholder="A123456789" />
              </div>
              {/* 生日 */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-gray-600">生日（民國）</label>
                <MemberDatePicker value={draft.birthDate} onChange={v => setField('birthDate', v)} placeholder="請選擇" />
              </div>
              {/* 身分 */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-gray-600">身分</label>
                <select value={draft.identity} onChange={e => setField('identity', e.target.value as MemberIdentity)} className={inputCls}>
                  {IDENTITY_OPTIONS.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                </select>
              </div>
              {/* 教練證年份 */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-gray-600">教練證年份（民國）</label>
                <input value={draft.coachCertYear} onChange={e => setField('coachCertYear', e.target.value.replace(/\D/g, ''))} maxLength={3} className={inputCls} placeholder="112" />
              </div>
              {/* 緊急聯絡人 */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-gray-600">緊急聯絡人</label>
                <input value={draft.emergencyContactName} onChange={e => setField('emergencyContactName', e.target.value)} className={inputCls} />
              </div>
              {/* 緊急聯絡人電話 */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-gray-600">緊急聯絡人電話</label>
                <input value={draft.emergencyContactPhone} onChange={e => setField('emergencyContactPhone', e.target.value.replace(/\D/g, ''))} maxLength={10} className={inputCls} />
              </div>
              {/* 關係 */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-gray-600">關係</label>
                <select value={draft.emergencyContactRelation} onChange={e => setField('emergencyContactRelation', e.target.value)} className={inputCls}>
                  <option value="">請選擇</option>
                  {RELATION_OPTIONS.map(r => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
            </div>
            {/* 年度紀錄 */}
            {schemaReady && (
              <div className="mt-4">
                <p className="mb-1 text-xs font-medium text-gray-600">年度紀錄</p>
                <div className="grid gap-2 md:grid-cols-3">
                  {recordYears.map(y => {
                    const r = getYearRecord(draft, y);
                    return (
                      <div key={y} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded border border-slate-300 bg-white px-3 py-2 text-sm">
                        <span className="font-medium">{y}年</span>
                        <label className="inline-flex items-center gap-1.5">
                          <input type="checkbox" checked={r.feePaid} onChange={e => setYearField(y, 'feePaid', e.target.checked)} />
                          繳會費
                        </label>
                        <label className="inline-flex items-center gap-1.5">
                          <input type="checkbox" checked={r.giftReceived} onChange={e => setYearField(y, 'giftReceived', e.target.checked)} />
                          領取會員禮
                        </label>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="mt-4 flex gap-2">
              <button type="submit" disabled={saving}
                className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm text-white hover:bg-blue-700 disabled:bg-gray-300">
                <Save size={15} />{saving ? '儲存中...' : '儲存'}
              </button>
              <button type="button" onClick={() => setEditorMode(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">
                取消
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── 搜尋到唯一一筆：直接顯示完整資料 ──── */}
      {!loading && !editorMode && onlyMatch && (
        <MemberDetail member={onlyMatch} years={recordYears} activeYear={filterYear} savingYear={savingYear}
          onToggleYear={field => handleToggleYear(onlyMatch, field)} onEdit={() => openEdit(onlyMatch)} />
      )}

      {/* ── 列表 ──────────────────────────────── */}
      {loading ? (
        <p className="py-8 text-center text-gray-400">載入中…</p>
      ) : (
        <>
          <p className="mb-2 text-sm text-gray-500">共 {filtered.length} 位會員</p>
          {sortKey && (
            <p className="mb-2 text-xs text-blue-500">
              依「{{'memberNo':'會員編號','name':'姓名','email':'Email','phone':'電話','identity':'身分','birthDate':'生日','emergencyContactName':'緊急聯絡人'}[sortKey]}」{sortDir === 'asc' ? '↑ 升冪' : '↓ 降冪'}排序
              <button className="underline" onClick={() => setSortKey('')}>清除</button>
            </p>
          )}
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs font-semibold text-gray-600">
                  {([
                    { key: 'memberNo',         label: '會員編號' },
                    { key: 'name',             label: '姓名' },
                    { key: 'email',            label: 'Email' },
                    { key: 'phone',            label: '電話' },
                    { key: 'identity',         label: '身分' },
                    { key: 'birthDate',        label: '生日(民國)' },
                    { key: 'emergencyContactName', label: '緊急聯絡人' },
                  ] as { key: keyof MemberProfile; label: string }[]).map(col => (
                    <th key={col.key}
                      className="cursor-pointer select-none whitespace-nowrap px-3 py-2 hover:text-gray-900"
                      onClick={() => handleSort(col.key)}>
                      <span className="inline-flex items-center gap-0.5">
                        {col.label}
                        {sortKey === col.key
                          ? sortDir === 'asc'
                            ? <ChevronUp size={12} className="text-blue-500" />
                            : <ChevronDown size={12} className="text-blue-500" />
                          : <ChevronsUpDown size={12} className="text-gray-300" />
                        }
                      </span>
                    </th>
                  ))}
                  <th className="whitespace-nowrap px-3 py-2">{filterYear}年度</th>
                  <th className="px-3 py-2 text-center">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {sorted.length === 0 ? (
                  <tr><td colSpan={9} className="py-8 text-center text-gray-400">尚無會員資料</td></tr>
                ) : sorted.map(m => (
                  <tr key={m.id} className="hover:bg-gray-50">
                    <td className="px-3 py-2 text-gray-600">{m.memberNo}</td>
                    <td className="whitespace-nowrap px-3 py-2 font-medium">{m.name}</td>
                    <td className="px-3 py-2 text-gray-600">{m.email}</td>
                    <td className="px-3 py-2 text-gray-600">{m.phone}</td>
                    <td className="px-3 py-2">
                      <span className="whitespace-nowrap rounded-full bg-blue-50 px-2 py-0.5 text-xs text-blue-700">
                        {IDENTITY_LABEL[m.identity] || m.identity}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-gray-600">{m.birthDate}</td>
                    <td className="px-3 py-2 text-gray-600">{m.emergencyContactName}</td>
                    <td className="px-3 py-2">
                      <div className="flex gap-1">
                        <StatusBadge on={getYearRecord(m, filterYear).feePaid}>會費</StatusBadge>
                        <StatusBadge on={getYearRecord(m, filterYear).giftReceived}>會員禮</StatusBadge>
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex justify-center gap-1">
                        <button onClick={() => openEdit(m)} title="編輯"
                          className="rounded p-1.5 text-blue-600 hover:bg-blue-50">
                          <Pencil size={14} />
                        </button>
                        <button onClick={() => handleDelete(m.id!, m.name)} disabled={deletingId === m.id}
                          title="刪除" className="rounded p-1.5 text-red-500 hover:bg-red-50 disabled:opacity-40">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};

export default AdminMembers;
