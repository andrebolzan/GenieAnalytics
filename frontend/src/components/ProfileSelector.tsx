import { Headphones, LineChart, Network, Sliders } from 'lucide-react';
import type { UserProfileMode } from '../types/profile';
import './ProfileSelector.css';

interface ProfileSelectorProps {
  currentProfile: UserProfileMode;
  onProfileChange: (mode: UserProfileMode) => void;
  showRawData: boolean;
  onToggleRawData: () => void;
}

export default function ProfileSelector({
  currentProfile,
  onProfileChange,
  showRawData,
  onToggleRawData
}: ProfileSelectorProps) {
  return (
    <div className="profile-selector-container">
      <div className="profile-pills" role="radiogroup" aria-label="Perfil de Operação">
        <button
          type="button"
          className={`profile-pill ${currentProfile === 'supervisao' ? 'active' : ''}`}
          onClick={() => onProfileChange('supervisao')}
          title="Supervisão: foco executivo em dados e estabilidade"
        >
          <LineChart size={14} />
          <span>Supervisão</span>
        </button>

        <button
          type="button"
          className={`profile-pill ${currentProfile === 'analista' ? 'active' : ''}`}
          onClick={() => onProfileChange('analista')}
          title="Analista de Rede: foco em gerência do parque, firmware e espectro"
        >
          <Network size={14} />
          <span>Analista de Rede</span>
        </button>

        <button
          type="button"
          className={`profile-pill ${currentProfile === 'atendimento' ? 'active' : ''}`}
          onClick={() => onProfileChange('atendimento')}
          title="Atendimento: triagem de suporte rápido, caminho do sinal e ações"
        >
          <Headphones size={14} />
          <span>Atendimento</span>
        </button>
      </div>

      <button
        type="button"
        className={`raw-data-toggle ${showRawData ? 'active' : ''}`}
        onClick={onToggleRawData}
        title="Alternar visibilidade de dados técnicos avançados do MongoDB/TR-069"
      >
        <Sliders size={13} />
        <span>{showRawData ? 'Modo Técnico (ON)' : 'Modo Técnico (OFF)'}</span>
      </button>
    </div>
  );
}
