import { Badge } from '@/components/ui/badge';
import { 
  Upload, 
  Mic, 
  FileText, 
  Sparkles, 
  Eye, 
  Check, 
  X, 
  AlertTriangle,
  type LucideIcon
} from 'lucide-react';

interface StatusBadgeProps {
  status: string;
  className?: string;
}

const statusConfig: Record<string, {
  label: string;
  Icon: LucideIcon;
  variant: 'default' | 'secondary' | 'destructive';
  color: string;
  animated?: boolean;
}> = {
  uploaded: {
    label: 'Uploaded',
    Icon: Upload,
    variant: 'secondary',
    color: 'bg-blue-500'
  },
  transcribing: {
    label: 'Transcribing',
    Icon: Mic,
    variant: 'default',
    color: 'bg-blue-500',
    animated: true
  },
  transcribed: {
    label: 'Transcribed',
    Icon: FileText,
    variant: 'secondary',
    color: 'bg-green-500'
  },
  drafting: {
    label: 'Drafting',
    Icon: Sparkles,
    variant: 'default',
    color: 'bg-orange-500',
    animated: true
  },
  pending_review: {
    label: 'Ready for Review',
    Icon: Eye,
    variant: 'default',
    color: 'bg-green-500'
  },
  approved: {
    label: 'Approved',
    Icon: Check,
    variant: 'default',
    color: 'bg-green-600'
  },
  rejected: {
    label: 'Rejected',
    Icon: X,
    variant: 'destructive',
    color: 'bg-red-500'
  },
  error: {
    label: 'Error',
    Icon: AlertTriangle,
    variant: 'destructive',
    color: 'bg-red-600'
  }
};

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const config = statusConfig[status] || statusConfig.uploaded;
  const { Icon } = config;
  
  return (
    <Badge 
      variant={config.variant} 
      className={`${className} ${config.animated ? 'animate-pulse' : ''}`}
      data-testid={`status-${status}`}
    >
      <Icon className="h-3 w-3 mr-1" />
      {config.label}
    </Badge>
  );
}

export function StatusProgress({ status }: { status: string }) {
  const steps = ['uploaded', 'transcribing', 'transcribed', 'drafting', 'pending_review'];
  const currentIndex = steps.indexOf(status);
  
  return (
    <div className="grid grid-cols-5 gap-2 mb-3">
      {steps.map((step, index) => {
        const config = statusConfig[step];
        const { Icon } = config;
        const isActive = index <= currentIndex;
        const isCurrent = index === currentIndex;
        
        return (
          <div key={step} className="flex flex-col items-center">
            <div 
              className={`w-8 h-8 rounded-full flex items-center justify-center ${
                isActive 
                  ? `${config.color} text-white ${isCurrent && config.animated ? 'animate-pulse' : ''}` 
                  : 'bg-gray-300 text-gray-500'
              }`}
            >
              <Icon className="h-4 w-4" />
            </div>
            <span className={`text-xs mt-1 font-medium ${
              isActive ? 'text-gray-900' : 'text-gray-500'
            }`}>
              {config.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}
