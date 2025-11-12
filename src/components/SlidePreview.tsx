import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

const SlidePreview = ({ currentSlideIndex, slides, onPrevSlide, onNextSlide, onSlideMouseOver, onSlideMouseOut }: any) => (
  <div className="flex justify-between mb-2">
    <div className="flex items-center">
      <button 
        onClick={onPrevSlide}
        className="p-1 mr-2 bg-gray-200 rounded hover:bg-gray-300 disabled:opacity-50"
        disabled={currentSlideIndex === 0}
      >
        <ChevronLeft size={16} />
      </button>
      <span className="mx-2 text-sm bg-gray-100 px-2 py-1 rounded">
        {currentSlideIndex + 1} / {slides.length}
      </span>
      <button 
        onClick={onNextSlide}
        className="p-1 ml-2 bg-gray-200 rounded hover:bg-gray-300 disabled:opacity-50"
        disabled={currentSlideIndex === slides.length - 1}
      >
        <ChevronRight size={16} />
      </button>
    </div>
  </div>
);

export default SlidePreview;
