export default function MicButton({ active, onClick, text, style }) {
  return (
    <button className={'btn sm ' + (active ? 'primary mic-on' : 'ghost')} onClick={onClick} style={style}>
      {active ? '■ 停止' : '🎤 ' + (text || '语音')}
    </button>
  );
}
