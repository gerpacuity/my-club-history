import { useState, useEffect } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Calendar, CheckCircle, Clock, Target, Users, Trophy, BookOpen, Rocket } from 'lucide-react';
import { queryClient, apiRequest } from '@/lib/queryClient';
import { useToast } from '@/hooks/use-toast';
import { CLUB_PHASES, COMMUNITY_EVENTS } from '@shared/progressConstants';

interface ProgressTabProps {
  projectId: string;
}

export function ProgressTab({ projectId }: ProgressTabProps) {
  const { toast } = useToast();
  
  // Fetch club progress data
  const { data: progressData, isLoading } = useQuery({
    queryKey: ['/api/club-progress', projectId],
    enabled: !!projectId
  });

  const currentPhase = progressData?.progress?.current_phase || 'foundation';
  const currentPhaseIndex = CLUB_PHASES.findIndex(phase => phase.id === currentPhase);
  const progressPercentage = ((currentPhaseIndex + 1) / CLUB_PHASES.length) * 100;

  // Calculate week number (assuming 16-week timeline)
  const startDate = progressData?.progress?.phase_start_date ? new Date(progressData.progress.phase_start_date) : new Date();
  const currentDate = new Date();
  const weeksDiff = Math.ceil((currentDate.getTime() - startDate.getTime()) / (7 * 24 * 60 * 60 * 1000));
  const currentWeek = Math.max(1, Math.min(16, weeksDiff));

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="h-32 bg-gray-100 rounded-lg animate-pulse"></div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-40 bg-gray-100 rounded-lg animate-pulse"></div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Progress Overview Header */}
      <Card className="border-2 border-blue-200 bg-gradient-to-r from-blue-50 to-indigo-50">
        <CardContent className="p-8">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-3xl font-bold text-gray-900 mb-2">Club Progress Tracker</h2>
              <p className="text-lg text-gray-600">
                16-Week Structured Timeline • Week {currentWeek} • {CLUB_PHASES[currentPhaseIndex]?.title} Phase
              </p>
            </div>
            <div className="text-right">
              <div className="text-4xl font-bold text-blue-600 mb-1">{Math.round(progressPercentage)}%</div>
              <div className="text-sm text-gray-500">Complete</div>
            </div>
          </div>
          
          {/* Progress Bar */}
          <div className="mb-6">
            <Progress value={progressPercentage} className="h-3 bg-gray-200" />
            <div className="flex justify-between mt-2 text-xs text-gray-500">
              <span>Week 1</span>
              <span>Week 4</span>
              <span>Week 8</span>
              <span>Week 12</span>
              <span>Week 16</span>
            </div>
          </div>

          {/* Phase Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {CLUB_PHASES.map((phase, index) => {
              const isCompleted = index < currentPhaseIndex;
              const isCurrent = index === currentPhaseIndex;
              const isUpcoming = index > currentPhaseIndex;
              
              let bgColor = 'bg-gray-100';
              let textColor = 'text-gray-500';
              let icon = <Clock className="h-5 w-5" />;
              
              if (isCompleted) {
                bgColor = 'bg-green-100 border-green-300';
                textColor = 'text-green-700';
                icon = <CheckCircle className="h-5 w-5 text-green-600" />;
              } else if (isCurrent) {
                bgColor = `bg-${phase.color}-100 border-${phase.color}-300`;
                textColor = `text-${phase.color}-700`;
                icon = getPhaseIcon(phase.id);
              }

              return (
                <Card key={phase.id} className={`${bgColor} border-2 ${isCurrent ? 'shadow-lg' : ''}`}>
                  <CardContent className="p-4">
                    <div className="flex items-center gap-2 mb-2">
                      {icon}
                      <h3 className={`font-semibold ${textColor}`}>{phase.title}</h3>
                    </div>
                    <p className="text-sm text-gray-600 mb-2">{phase.description}</p>
                    <Badge variant={isCompleted ? 'default' : isCurrent ? 'secondary' : 'outline'} className="text-xs">
                      Weeks {phase.weeks}
                    </Badge>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Phase-Specific Content */}
      <Tabs value={currentPhase} className="w-full">
        <TabsList className="grid w-full grid-cols-4">
          {CLUB_PHASES.map((phase) => (
            <TabsTrigger 
              key={phase.id} 
              value={phase.id}
              disabled={CLUB_PHASES.findIndex(p => p.id === phase.id) > currentPhaseIndex}
              className="data-[state=active]:bg-blue-100 data-[state=active]:text-blue-700"
            >
              {phase.title}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="foundation" className="mt-6">
          <PhaseFoundation projectId={projectId} />
        </TabsContent>

        <TabsContent value="collection" className="mt-6">
          <PhaseCollection projectId={projectId} />
        </TabsContent>

        <TabsContent value="processing" className="mt-6">
          <PhaseProcessing projectId={projectId} />
        </TabsContent>

        <TabsContent value="production" className="mt-6">
          <PhaseProduction projectId={projectId} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function getPhaseIcon(phaseId: string) {
  switch (phaseId) {
    case 'foundation': return <Target className="h-5 w-5 text-blue-600" />;
    case 'collection': return <Users className="h-5 w-5 text-green-600" />;
    case 'processing': return <BookOpen className="h-5 w-5 text-orange-600" />;
    case 'production': return <Rocket className="h-5 w-5 text-purple-600" />;
    default: return <Clock className="h-5 w-5" />;
  }
}

// Phase-specific components (placeholder implementations)
function PhaseFoundation({ projectId }: { projectId: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Target className="h-5 w-5 text-blue-600" />
          Phase 1: Foundation Setup
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-gray-600 mb-4">
          Select your themes and confirm targets. Once locked, these cannot be changed.
        </p>
        <Button className="bg-blue-600 hover:bg-blue-700" data-testid="button-start-theme-selection">
          Start Theme Selection
        </Button>
      </CardContent>
    </Card>
  );
}

function PhaseCollection({ projectId }: { projectId: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Users className="h-5 w-5 text-green-600" />
          Phase 2: Content Collection
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-gray-600 mb-4">
          Gather content to meet your selected targets. Track progress and plan your Members' Night.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Button variant="outline" data-testid="button-view-targets">
            View Targets
          </Button>
          <Button variant="outline" data-testid="button-plan-members-night">
            Plan Members' Night
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function PhaseProcessing({ projectId }: { projectId: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-orange-600" />
          Phase 3: AI Processing
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-gray-600 mb-4">
          Content is locked. AI is processing your submissions into chapters. Plan your Preview Night.
        </p>
        <Button variant="outline" data-testid="button-preview-chapters">
          Preview Chapters
        </Button>
      </CardContent>
    </Card>
  );
}

function PhaseProduction({ projectId }: { projectId: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Rocket className="h-5 w-5 text-purple-600" />
          Phase 4: Production & Launch
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-gray-600 mb-4">
          Design finalization and printing. Prepare for your book launch celebration.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Button variant="outline" data-testid="button-review-design">
            Review Design
          </Button>
          <Button variant="outline" data-testid="button-plan-launch">
            Plan Launch Event
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}