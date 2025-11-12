import React from 'react';

const StatusBar = ({ slideCount, currentSlide, characterCount }: any) => (
  <div className="h-6 bg-gray-800 text-gray-300 px-3 flex items-center justify-between text-xs">
    <div className="flex space-x-4">
      <span>スライド: {slideCount}枚</span>
      <span>現在: {currentSlide}</span>
      <span>文字数: {characterCount}</span>
    </div>
    <div className="flex space-x-2">
      <span className="text-green-400">● 自動保存</span>
    </div>
  </div>
);

export default StatusBar;
