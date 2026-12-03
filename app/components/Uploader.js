'use client';

import { useRef, useState } from 'react';

export const MAX_IMAGES = 200;

export default function Uploader({
  images,
  onAdd,
  onRemove,
  onClear,
  disabled,
  compact,
  notice,
  onDismissNotice,
}) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [adding, setAdding] = useState(false);

  const handleFiles = async (fileList) => {
    if (!fileList || !fileList.length) return;
    setAdding(true);
    try {
      await onAdd(Array.from(fileList));
    } finally {
      setAdding(false);
    }
  };

  const full = images.length >= MAX_IMAGES;

  return (
    <div className="uploader">
      {notice && (
        <div className="notice" role="status">
          <span>{notice}</span>
          <button className="notice-x" onClick={onDismissNotice} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}

      <div
        className={`dropzone${dragging ? ' dragging' : ''}${compact ? ' compact' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!disabled) handleFiles(e.dataTransfer.files);
        }}
      >
        <div className="dropzone-icon" aria-hidden>
          📷
        </div>
        <p className="dropzone-title">
          {adding
            ? 'Processing photos…'
            : full
              ? 'Session full — 200/200 photos'
              : 'Drag & drop photos of math or engineering problems here'}
        </p>
        <p className="dropzone-sub">
          Handwritten or printed · JPG, PNG, WEBP · up to {MAX_IMAGES} photos per session
        </p>
        <div className="dropzone-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={disabled || full || adding}
            onClick={() => inputRef.current?.click()}
          >
            {images.length ? '+ Add more photos' : 'Choose photos'}
          </button>
          {images.length > 0 && (
            <button type="button" className="btn btn-ghost" disabled={disabled} onClick={onClear}>
              Clear all
            </button>
          )}
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {images.length > 0 && (
        <div className="thumb-header">
          <span className="thumb-count">
            <strong>{images.length}</strong> / {MAX_IMAGES} photos
          </span>
          {full && <span className="chip chip-warn">Limit reached</span>}
        </div>
      )}

      {images.length > 0 && (
        <div className={`thumb-grid${compact ? ' compact' : ''}`}>
          {images.map((img, i) => (
            <div className="thumb" key={img.id} title={img.name}>
              <img src={img.dataUrl} alt={img.name} loading="lazy" />
              <span className="thumb-num">{i + 1}</span>
              {!disabled && (
                <button
                  type="button"
                  className="thumb-x"
                  aria-label={`Remove photo ${i + 1}`}
                  onClick={() => onRemove(img.id)}
                >
                  ×
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
