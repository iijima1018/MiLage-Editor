import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search, UserCircle2, X } from 'lucide-react';
import { getUsersApi, UserInfo } from '../db/apiClient';

interface ComparisonUserModalProps {
  onClose: () => void;
  onSelectUser: (username: string) => Promise<void>;
  initialSelectedUser?: string | null;
  usersOverride?: UserInfo[];
  heading?: string;
  description?: string;
  confirmLabel?: string;
  searchPlaceholder?: string;
  radioGroupName?: string;
  emptyStateText?: string;
  loadingText?: string;
}

const ComparisonUserModal: React.FC<ComparisonUserModalProps> = ({
  onClose,
  onSelectUser,
  initialSelectedUser,
  usersOverride,
  heading = '比較活動ユーザーを選択',
  description = 'データベースに保存されたユーザーを選んで比較活動モードを開始します。',
  confirmLabel = 'このユーザーを読み込む',
  searchPlaceholder = 'ユーザー名で検索',
  radioGroupName = 'comparison-user',
  emptyStateText = 'ユーザーが見つかりませんでした',
  loadingText = '読み込み中...'
}) => {
  const [users, setUsers] = useState<UserInfo[]>([]);
  const [searchText, setSearchText] = useState('');
  const [selectedUser, setSelectedUser] = useState(initialSelectedUser || '');
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchUsers = useCallback(async () => {
    if (usersOverride) {
      return;
    }
    setIsLoadingUsers(true);
    setError(null);
    try {
      const response = await getUsersApi();
      if (response.success && Array.isArray(response.users)) {
        setUsers(response.users);
      } else {
        setError(response.error || 'ユーザー一覧の取得に失敗しました');
      }
    } catch (err) {
      console.error('[ComparisonUserModal] Failed to fetch users', err);
      setError('ユーザー一覧の取得に失敗しました');
    } finally {
      setIsLoadingUsers(false);
    }
  }, []);

  useEffect(() => {
    if (usersOverride) {
      setUsers(usersOverride);
      setIsLoadingUsers(false);
      return;
    }
    fetchUsers();
  }, [fetchUsers, usersOverride]);

  useEffect(() => {
    setSelectedUser(initialSelectedUser || '');
  }, [initialSelectedUser]);

  const filteredUsers = useMemo(() => {
    if (!searchText.trim()) return users;
    const lower = searchText.trim().toLowerCase();
    return users.filter((user) => user.username.toLowerCase().includes(lower));
  }, [users, searchText]);

  const handleConfirm = async () => {
    if (!selectedUser) {
      setError('ユーザーを選択してください');
      return;
    }
    setIsApplying(true);
    setError(null);
    try {
      await onSelectUser(selectedUser);
      onClose();
    } catch (err: any) {
      const message = err?.message || 'ユーザーの読み込みに失敗しました';
      setError(message);
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={onClose}>
      <div
        className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-full overflow-hidden"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div>
            <h2 className="text-xl font-semibold text-gray-900">{heading}</h2>
            <p className="text-sm text-gray-500 mt-1">{description}</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-gray-100" aria-label="閉じる">
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="flex items-center flex-1 border border-gray-200 rounded-lg px-3 py-2 bg-white">
              <Search size={16} className="text-gray-400" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder={searchPlaceholder}
                className="flex-1 ml-2 text-sm outline-none"
              />
            </div>
            <button
              type="button"
              onClick={fetchUsers}
              className="flex items-center gap-1 text-sm px-3 py-2 rounded border border-gray-200 hover:bg-gray-50"
              disabled={isLoadingUsers}
            >
              <RefreshCw size={16} className={isLoadingUsers ? 'animate-spin' : ''} />
              更新
            </button>
          </div>

          <div className="border border-gray-200 rounded-lg h-64 overflow-auto bg-gray-50">
            {isLoadingUsers ? (
              <div className="flex items-center justify-center h-full text-sm text-gray-500">{loadingText}</div>
            ) : filteredUsers.length === 0 ? (
              <div className="flex items-center justify-center h-full text-sm text-gray-500">{emptyStateText}</div>
            ) : (
              <ul className="divide-y divide-gray-200">
                {filteredUsers.map((user) => (
                  <li key={user.username} className="bg-white">
                    <label className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-gray-50">
                      <input
                        type="radio"
                        name={radioGroupName}
                        value={user.username}
                        checked={selectedUser === user.username}
                        onChange={() => {
                          setSelectedUser(user.username);
                        }}
                        className="text-blue-600"
                      />
                      <UserCircle2 size={20} className="text-gray-400" />
                      <div className="flex flex-col">
                        <span className="text-sm font-semibold text-gray-800">{user.username}</span>
                        <span className="text-xs text-gray-500">登録日: {new Date(user.createdAt).toLocaleString()}</span>
                      </div>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm rounded border border-gray-300 hover:bg-gray-100"
            >
              キャンセル
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className="px-4 py-2 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60"
              disabled={!selectedUser || isApplying}
            >
              {isApplying ? '読み込み中...' : confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ComparisonUserModal;
