import React, { useRef } from 'react';
import { Upload, X, Image as ImageIcon } from 'lucide-react';

export default function ImageUploadField({
  label = 'Item Photograph (Optional)',
  value,
  onChange,
  addToast,
  maxMb = 2,
}) {
  const inputRef = useRef(null);

  const handleFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      if (addToast) addToast('Only PNG, JPG, or WebP images are allowed.', 'warning');
      return;
    }
    if (file.size > maxMb * 1024 * 1024) {
      if (addToast) addToast(`Image must be smaller than ${maxMb} MB.`, 'warning');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => onChange(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  return (
    <div className="field">
      <label>{label}</label>
      <div className="upload-drop-row">
        <div className="upload-thumb">
          {value ? (
            <img src={value} alt="Upload preview" />
          ) : (
            <ImageIcon size={22} />
          )}
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--heading)' }}>
            {value ? 'Photograph attached' : 'Upload a clear photo'}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            PNG, JPG, or WebP · Max {maxMb} MB
          </div>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          hidden
          onChange={handleFile}
        />
        {value ? (
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={() => {
              onChange('');
              if (inputRef.current) inputRef.current.value = '';
            }}
          >
            <X size={14} /> Remove
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => inputRef.current?.click()}
          >
            <Upload size={14} /> Choose File
          </button>
        )}
      </div>
    </div>
  );
}
