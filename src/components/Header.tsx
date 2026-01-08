import React from 'react';
import { useAuth } from '../contexts/AuthContext';

const Header = () => {
  const { username, logout } = useAuth();
  
  return (
    <div className="flex flex-row h-12 bg-gray-800 text-white p-3 items-center justify-between">
      <h1 className="text-xl font-bold">セマンティクスアウェア教材エディタ</h1>
      <div className="flex items-center gap-4">
        <span className="text-sm text-gray-300">
          ログイン中: <span className="font-medium text-white">{username}</span>
        </span>
        <button
          onClick={logout}
          className="px-3 py-1 text-sm bg-gray-700 hover:bg-gray-600 rounded transition"
        >
          ログアウト
        </button>
      </div>
    </div>
  );
};

export default Header;
