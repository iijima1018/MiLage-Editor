import React from 'react';

interface StatusBarProps {
  slideCount: number;
  currentSlide: number;
  characterCount: number;
  isSaving?: boolean;
  lastSavedAt?: Date | null;
}

const StatusBar = ({ slideCount, currentSlide, characterCount, isSaving = false, lastSavedAt = null }: StatusBarProps) => {
  const statusText = isSaving
    ? '保存中...'
    : lastSavedAt
      ? `最終保存: ${lastSavedAt.toLocaleString()}`
      : '未保存';
  const indicatorClass = isSaving
    ? 'text-yellow-300'
    : lastSavedAt
      ? 'text-green-400'
      : 'text-gray-400';

  return (
    <div className="h-6 bg-gray-800 text-gray-300 px-3 flex items-center justify-between text-xs">
      <div className="flex space-x-4">
        <span>スライド: {slideCount}枚</span>
        <span>現在: {currentSlide}</span>
        <span>文字数: {characterCount}</span>
      </div>
      <div className="flex space-x-2">
        <span className={indicatorClass}>● {statusText}</span>
      </div>
    </div>
  );
};

export default StatusBar;
