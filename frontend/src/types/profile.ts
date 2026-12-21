export type UserProfileMode = 'supervisao' | 'analista' | 'atendimento';

export type DashboardWidgetId =
  | 'stability'
  | 'lifecycle'
  | 'traffic'
  | 'quality'
  | 'models'
  | 'firmware';

export type CpeTabId =
  | 'overview'
  | 'wifi-analysis'
  | 'atendimento'
  | 'traffic'
  | 'cpu'
  | 'reboots'
  | 'timeline'
  | 'clients'
  | 'configuration'
  | 'raw-params';

export interface ProfilePreferences {
  activeProfile: UserProfileMode;
  showRawAdminData: boolean;
  widgetsOrder: DashboardWidgetId[];
  cpeTabsOrder: CpeTabId[];
}

export const DEFAULT_PREFERENCES: ProfilePreferences = {
  activeProfile: 'supervisao',
  showRawAdminData: false,
  widgetsOrder: ['stability', 'lifecycle', 'traffic', 'models', 'quality', 'firmware'],
  cpeTabsOrder: ['overview', 'wifi-analysis', 'atendimento', 'traffic', 'cpu', 'reboots', 'timeline', 'clients', 'configuration']
};

export const PROFILE_LABELS: Record<UserProfileMode, { label: string; icon: string; description: string }> = {
  supervisao: {
    label: 'Supervisão',
    icon: 'LineChart',
    description: 'Foco executivo em KPIs agregados, estabilidade e tráfego'
  },
  analista: {
    label: 'Analista de Rede',
    icon: 'Router',
    description: 'Foco técnico em parque, conformidade de firmware e espectro'
  },
  atendimento: {
    label: 'Atendimento',
    icon: 'Headphones',
    description: 'Foco no assinante, triagem em 4 etapas e diagnóstico rápido'
  }
};
