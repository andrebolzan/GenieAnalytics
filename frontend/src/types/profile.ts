export type UserProfileMode = 'supervisao' | 'analista' | 'atendimento';

export type DashboardWidgetId =
  | 'stability'
  | 'lifecycle'
  | 'quality'
  | 'models'
  | 'inventory' | 'reboots' | 'wifi' | 'groups' | 'geo' | 'firmware';

export type CpeTabId =
  | 'overview'
  | 'wifi-analysis'
  | 'atendimento'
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
  widgetsOrder: ['inventory','lifecycle','stability','reboots','wifi','models','groups','firmware','quality','geo'],
  cpeTabsOrder: ['overview', 'wifi-analysis', 'atendimento', 'cpu', 'reboots', 'timeline', 'clients', 'configuration']
};

export const PROFILE_LABELS: Record<UserProfileMode, { label: string; icon: string; description: string }> = {
  supervisao: {
    label: 'Gerência',
    icon: 'LineChart',
    description: 'Disponibilidade das CPEs, estabilidade e versões de firmware'
  },
  analista: {
    label: 'Redes',
    icon: 'Router',
    description: 'Foco técnico em parque, conformidade de firmware e espectro'
  },
  atendimento: {
    label: 'Atendimento',
    icon: 'Headphones',
    description: 'Foco no assinante, triagem em 4 etapas e diagnóstico rápido'
  }
};
