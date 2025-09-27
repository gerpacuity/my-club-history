import { useState, useEffect } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AlertCircle, Calendar, CheckCircle, Clock, Target, Users, Trophy, BookOpen, Rocket, Lock, Unlock } from 'lucide-react';
import { queryClient, apiRequest } from '@/lib/queryClient';
import { useToast } from '@/hooks/use-toast';
import { CLUB_PHASES, COMMUNITY_EVENTS, INTERVIEW_THEMES, PHOTO_CATEGORIES, WRITTEN_ELEMENTS } from '@shared/progressConstants';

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

// Phase-specific components
function PhaseFoundation({ projectId }: { projectId: string }) {
  const [showWizard, setShowWizard] = useState(false);
  const [selectedThemes, setSelectedThemes] = useState({
    interviews: [] as string[],
    photos: [] as string[],
    written: [] as string[]
  });
  const [customTargets, setCustomTargets] = useState<Record<string, number>>({});
  const [isLocked, setIsLocked] = useState(false);
  const { toast } = useToast();

  // Fetch existing theme selections
  const { data: progressData } = useQuery({
    queryKey: ['/api/club-progress', projectId],
    enabled: !!projectId
  });

  // Initialize from existing data
  useEffect(() => {
    if (progressData?.themeSelections) {
      const interviews = progressData.themeSelections
        .filter((s: any) => s.theme_type === 'interview')
        .map((s: any) => s.theme_id);
      const photos = progressData.themeSelections
        .filter((s: any) => s.theme_type === 'photo')
        .map((s: any) => s.theme_id);
      const written = progressData.themeSelections
        .filter((s: any) => s.theme_type === 'written')
        .map((s: any) => s.theme_id);

      setSelectedThemes({ interviews, photos, written });
      
      // Set custom targets
      const targets: Record<string, number> = {};
      progressData.themeSelections.forEach((s: any) => {
        targets[s.theme_id] = s.target_count;
      });
      setCustomTargets(targets);
      setIsLocked(progressData.progress?.is_locked || false);
    }
  }, [progressData]);

  // Save theme selections mutation
  const saveThemesMutation = useMutation({
    mutationFn: async (themes: any) => {
      return await apiRequest('POST', `/api/club-progress/${projectId}/themes`, { themes });
    },
    onSuccess: () => {
      toast({
        title: "Themes Saved",
        description: "Your theme selections have been saved successfully."
      });
      queryClient.invalidateQueries({ queryKey: ['/api/club-progress', projectId] });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to save theme selections",
        variant: "destructive"
      });
    }
  });

  // Lock themes and advance phase
  const lockThemesMutation = useMutation({
    mutationFn: async () => {
      return await apiRequest('POST', `/api/club-progress/${projectId}/lock-themes`);
    },
    onSuccess: () => {
      toast({
        title: "Phase Completed",
        description: "Foundation phase locked. Advanced to Collection phase."
      });
      setIsLocked(true);
      setShowWizard(false);
      queryClient.invalidateQueries({ queryKey: ['/api/club-progress', projectId] });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to lock themes",
        variant: "destructive"
      });
    }
  });

  const handleThemeToggle = (type: 'interviews' | 'photos' | 'written', themeId: string) => {
    if (isLocked) return;
    
    setSelectedThemes(prev => ({
      ...prev,
      [type]: prev[type].includes(themeId)
        ? prev[type].filter(id => id !== themeId)
        : [...prev[type], themeId]
    }));
  };

  const handleTargetChange = (themeId: string, target: number) => {
    setCustomTargets(prev => ({ ...prev, [themeId]: target }));
  };

  const getThemeTarget = (themeId: string, defaultTarget: number) => {
    return customTargets[themeId] ?? defaultTarget;
  };

  const handleSaveThemes = () => {
    const themes = [
      ...selectedThemes.interviews.map(id => ({
        theme_type: 'interview',
        theme_id: id,
        target_count: getThemeTarget(id, INTERVIEW_THEMES.find(t => t.id === id)?.defaultTarget || 2)
      })),
      ...selectedThemes.photos.map(id => ({
        theme_type: 'photo',
        theme_id: id,
        target_count: getThemeTarget(id, PHOTO_CATEGORIES.find(t => t.id === id)?.defaultTarget || 10)
      })),
      ...selectedThemes.written.map(id => ({
        theme_type: 'written',
        theme_id: id,
        target_count: getThemeTarget(id, WRITTEN_ELEMENTS.find(t => t.id === id)?.defaultTarget || 3)
      }))
    ];

    saveThemesMutation.mutate(themes);
  };

  const totalSelectedThemes = selectedThemes.interviews.length + selectedThemes.photos.length + selectedThemes.written.length;
  const canLock = totalSelectedThemes >= 5; // Minimum 5 themes selected

  if (!showWizard && !isLocked) {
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
          <Button 
            onClick={() => setShowWizard(true)}
            className="bg-blue-600 hover:bg-blue-700" 
            data-testid="button-start-theme-selection"
          >
            Start Theme Selection
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (isLocked) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Lock className="h-5 w-5 text-green-600" />
            Foundation Phase Complete
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="bg-green-50 border border-green-200 rounded-lg p-4 mb-4">
            <p className="text-green-800 font-medium mb-2">Themes Locked Successfully</p>
            <p className="text-green-700 text-sm">
              Your {totalSelectedThemes} selected themes are now locked and cannot be changed. 
              You can now proceed to the Collection phase.
            </p>
          </div>
          
          <div className="space-y-3">
            <h4 className="font-semibold text-gray-900">Selected Themes Summary:</h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
              <div>
                <p className="font-medium text-blue-600">Interviews ({selectedThemes.interviews.length})</p>
                <ul className="list-disc list-inside text-gray-600 mt-1">
                  {selectedThemes.interviews.slice(0, 3).map(id => {
                    const theme = INTERVIEW_THEMES.find(t => t.id === id);
                    return <li key={id}>{theme?.title}</li>;
                  })}
                  {selectedThemes.interviews.length > 3 && <li>+ {selectedThemes.interviews.length - 3} more</li>}
                </ul>
              </div>
              <div>
                <p className="font-medium text-green-600">Photos ({selectedThemes.photos.length})</p>
                <ul className="list-disc list-inside text-gray-600 mt-1">
                  {selectedThemes.photos.slice(0, 3).map(id => {
                    const theme = PHOTO_CATEGORIES.find(t => t.id === id);
                    return <li key={id}>{theme?.title}</li>;
                  })}
                  {selectedThemes.photos.length > 3 && <li>+ {selectedThemes.photos.length - 3} more</li>}
                </ul>
              </div>
              <div>
                <p className="font-medium text-orange-600">Written ({selectedThemes.written.length})</p>
                <ul className="list-disc list-inside text-gray-600 mt-1">
                  {selectedThemes.written.slice(0, 3).map(id => {
                    const theme = WRITTEN_ELEMENTS.find(t => t.id === id);
                    return <li key={id}>{theme?.title}</li>;
                  })}
                  {selectedThemes.written.length > 3 && <li>+ {selectedThemes.written.length - 3} more</li>}
                </ul>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Target className="h-5 w-5 text-blue-600" />
            Theme Selection Wizard
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="mb-6">
            <div className="flex items-center gap-2 mb-2">
              <Progress value={(totalSelectedThemes / 15) * 100} className="flex-1 h-2" />
              <span className="text-sm font-medium text-gray-600">
                {totalSelectedThemes}/15 themes
              </span>
            </div>
            <p className="text-sm text-gray-500">
              Select themes that represent your club's story. Minimum 5 themes required to proceed.
            </p>
          </div>

          <Tabs defaultValue="interviews" className="w-full">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="interviews" className="data-[state=active]:bg-blue-100">
                Interviews ({selectedThemes.interviews.length})
              </TabsTrigger>
              <TabsTrigger value="photos" className="data-[state=active]:bg-green-100">
                Photos ({selectedThemes.photos.length})
              </TabsTrigger>
              <TabsTrigger value="written" className="data-[state=active]:bg-orange-100">
                Written ({selectedThemes.written.length})
              </TabsTrigger>
            </TabsList>

            <TabsContent value="interviews" className="mt-6">
              <div className="space-y-4">
                <h4 className="font-semibold text-gray-900 mb-3">Interview Themes</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {INTERVIEW_THEMES.map(theme => (
                    <Card key={theme.id} className={`cursor-pointer transition-all ${
                      selectedThemes.interviews.includes(theme.id) 
                        ? 'border-blue-500 bg-blue-50' 
                        : 'border-gray-200 hover:border-gray-300'
                    }`}>
                      <CardContent className="p-4">
                        <div className="flex items-start gap-3">
                          <Checkbox
                            checked={selectedThemes.interviews.includes(theme.id)}
                            onCheckedChange={() => handleThemeToggle('interviews', theme.id)}
                            data-testid={`checkbox-interview-${theme.id}`}
                          />
                          <div className="flex-1 min-w-0">
                            <h5 className="font-medium text-gray-900 mb-1">{theme.title}</h5>
                            <p className="text-sm text-gray-600 mb-2">{theme.description}</p>
                            <div className="flex items-center gap-2">
                              <Label htmlFor={`target-${theme.id}`} className="text-xs text-gray-500">
                                Target:
                              </Label>
                              <Input
                                id={`target-${theme.id}`}
                                type="number"
                                min="1"
                                max="10"
                                value={getThemeTarget(theme.id, theme.defaultTarget)}
                                onChange={(e) => handleTargetChange(theme.id, parseInt(e.target.value) || theme.defaultTarget)}
                                className="w-16 h-7 text-xs"
                                data-testid={`input-target-${theme.id}`}
                              />
                              <span className="text-xs text-gray-500">interviews</span>
                            </div>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            </TabsContent>

            <TabsContent value="photos" className="mt-6">
              <div className="space-y-4">
                <h4 className="font-semibold text-gray-900 mb-3">Photo Categories</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {PHOTO_CATEGORIES.map(category => (
                    <Card key={category.id} className={`cursor-pointer transition-all ${
                      selectedThemes.photos.includes(category.id) 
                        ? 'border-green-500 bg-green-50' 
                        : 'border-gray-200 hover:border-gray-300'
                    }`}>
                      <CardContent className="p-4">
                        <div className="flex items-start gap-3">
                          <Checkbox
                            checked={selectedThemes.photos.includes(category.id)}
                            onCheckedChange={() => handleThemeToggle('photos', category.id)}
                            data-testid={`checkbox-photo-${category.id}`}
                          />
                          <div className="flex-1 min-w-0">
                            <h5 className="font-medium text-gray-900 mb-1">{category.title}</h5>
                            <p className="text-sm text-gray-600 mb-2">{category.description}</p>
                            <div className="flex items-center gap-2">
                              <Label htmlFor={`target-${category.id}`} className="text-xs text-gray-500">
                                Target:
                              </Label>
                              <Input
                                id={`target-${category.id}`}
                                type="number"
                                min="1"
                                max="50"
                                value={getThemeTarget(category.id, category.defaultTarget)}
                                onChange={(e) => handleTargetChange(category.id, parseInt(e.target.value) || category.defaultTarget)}
                                className="w-16 h-7 text-xs"
                                data-testid={`input-target-${category.id}`}
                              />
                              <span className="text-xs text-gray-500">photos</span>
                            </div>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            </TabsContent>

            <TabsContent value="written" className="mt-6">
              <div className="space-y-4">
                <h4 className="font-semibold text-gray-900 mb-3">Written Elements</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {WRITTEN_ELEMENTS.map(element => (
                    <Card key={element.id} className={`cursor-pointer transition-all ${
                      selectedThemes.written.includes(element.id) 
                        ? 'border-orange-500 bg-orange-50' 
                        : 'border-gray-200 hover:border-gray-300'
                    }`}>
                      <CardContent className="p-4">
                        <div className="flex items-start gap-3">
                          <Checkbox
                            checked={selectedThemes.written.includes(element.id)}
                            onCheckedChange={() => handleThemeToggle('written', element.id)}
                            data-testid={`checkbox-written-${element.id}`}
                          />
                          <div className="flex-1 min-w-0">
                            <h5 className="font-medium text-gray-900 mb-1">{element.title}</h5>
                            <p className="text-sm text-gray-600 mb-2">{element.description}</p>
                            <div className="flex items-center gap-2 text-xs text-gray-500">
                              <span>Target: {getThemeTarget(element.id, element.defaultTarget)} pieces</span>
                              <span>•</span>
                              <span>{element.wordCount} words each</span>
                            </div>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            </TabsContent>
          </Tabs>

          <div className="flex items-center justify-between mt-8 pt-6 border-t">
            <div className="flex items-center gap-2">
              {totalSelectedThemes < 5 && (
                <>
                  <AlertCircle className="h-4 w-4 text-orange-500" />
                  <span className="text-sm text-orange-600">
                    Select at least {5 - totalSelectedThemes} more theme(s) to proceed
                  </span>
                </>
              )}
              {totalSelectedThemes >= 5 && (
                <>
                  <CheckCircle className="h-4 w-4 text-green-500" />
                  <span className="text-sm text-green-600">
                    Ready to lock themes and advance to Collection phase
                  </span>
                </>
              )}
            </div>
            <div className="flex gap-3">
              <Button 
                variant="outline" 
                onClick={() => setShowWizard(false)}
                data-testid="button-cancel-selection"
              >
                Cancel
              </Button>
              <Button 
                onClick={handleSaveThemes}
                disabled={saveThemesMutation.isPending || totalSelectedThemes === 0}
                data-testid="button-save-themes"
              >
                {saveThemesMutation.isPending ? 'Saving...' : 'Save Progress'}
              </Button>
              <Button 
                onClick={() => lockThemesMutation.mutate()}
                disabled={!canLock || lockThemesMutation.isPending}
                className="bg-green-600 hover:bg-green-700"
                data-testid="button-lock-themes"
              >
                {lockThemesMutation.isPending ? 'Locking...' : 'Lock & Advance Phase'}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function PhaseCollection({ projectId }: { projectId: string }) {
  const [showTargets, setShowTargets] = useState(false);

  // Fetch club progress data for targets
  const { data: progressData } = useQuery({
    queryKey: ['/api/club-progress', projectId],
    enabled: !!projectId
  });

  const themeSelections = progressData?.themeSelections || [];
  const totalTargets = themeSelections.length;
  const completedTargets = 0; // TODO: Calculate from actual submissions

  if (showTargets) {
    return (
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Target className="h-5 w-5 text-green-600" />
                Content Targets Overview
              </div>
              <Button 
                variant="outline" 
                onClick={() => setShowTargets(false)}
                data-testid="button-back-to-collection"
              >
                Back to Collection
              </Button>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="mb-6">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-gray-600">Progress Overview</span>
                <span className="text-sm font-medium text-gray-900">{completedTargets}/{totalTargets} targets completed</span>
              </div>
              <Progress value={(completedTargets / totalTargets) * 100} className="h-2" />
            </div>

            <div className="space-y-4">
              <h4 className="font-semibold text-gray-900">Selected Themes & Targets</h4>
              
              {/* Interview Targets */}
              {themeSelections.filter((s: any) => s.theme_type === 'interview').length > 0 && (
                <div>
                  <h5 className="font-medium text-blue-600 mb-3">Interview Targets</h5>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {themeSelections
                      .filter((s: any) => s.theme_type === 'interview')
                      .map((selection: any) => {
                        const theme = INTERVIEW_THEMES.find(t => t.id === selection.theme_id);
                        return (
                          <Card key={selection.theme_id} className="border-blue-200">
                            <CardContent className="p-4">
                              <div className="flex justify-between items-start mb-2">
                                <h6 className="font-medium text-gray-900 text-sm">{theme?.title}</h6>
                                <Badge variant="outline" className="text-xs">
                                  0/{selection.target_count}
                                </Badge>
                              </div>
                              <p className="text-xs text-gray-600">{theme?.description}</p>
                              <Progress value={0} className="h-1 mt-2" />
                            </CardContent>
                          </Card>
                        );
                      })}
                  </div>
                </div>
              )}

              {/* Photo Targets */}
              {themeSelections.filter((s: any) => s.theme_type === 'photo').length > 0 && (
                <div>
                  <h5 className="font-medium text-green-600 mb-3">Photo Targets</h5>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {themeSelections
                      .filter((s: any) => s.theme_type === 'photo')
                      .map((selection: any) => {
                        const category = PHOTO_CATEGORIES.find(c => c.id === selection.theme_id);
                        return (
                          <Card key={selection.theme_id} className="border-green-200">
                            <CardContent className="p-4">
                              <div className="flex justify-between items-start mb-2">
                                <h6 className="font-medium text-gray-900 text-sm">{category?.title}</h6>
                                <Badge variant="outline" className="text-xs">
                                  0/{selection.target_count}
                                </Badge>
                              </div>
                              <p className="text-xs text-gray-600">{category?.description}</p>
                              <Progress value={0} className="h-1 mt-2" />
                            </CardContent>
                          </Card>
                        );
                      })}
                  </div>
                </div>
              )}

              {/* Written Targets */}
              {themeSelections.filter((s: any) => s.theme_type === 'written').length > 0 && (
                <div>
                  <h5 className="font-medium text-orange-600 mb-3">Written Content Targets</h5>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {themeSelections
                      .filter((s: any) => s.theme_type === 'written')
                      .map((selection: any) => {
                        const element = WRITTEN_ELEMENTS.find(e => e.id === selection.theme_id);
                        return (
                          <Card key={selection.theme_id} className="border-orange-200">
                            <CardContent className="p-4">
                              <div className="flex justify-between items-start mb-2">
                                <h6 className="font-medium text-gray-900 text-sm">{element?.title}</h6>
                                <Badge variant="outline" className="text-xs">
                                  0/{selection.target_count}
                                </Badge>
                              </div>
                              <p className="text-xs text-gray-600">{element?.description}</p>
                              <div className="flex items-center gap-2 text-xs text-gray-500 mt-1">
                                <span>{element?.wordCount} words each</span>
                              </div>
                              <Progress value={0} className="h-1 mt-2" />
                            </CardContent>
                          </Card>
                        );
                      })}
                  </div>
                </div>
              )}

              {totalTargets === 0 && (
                <div className="text-center py-8 text-gray-500">
                  <Target className="h-12 w-12 mx-auto mb-4 text-gray-300" />
                  <p>No themes selected yet. Return to Foundation phase to select themes.</p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Users className="h-5 w-5 text-green-600" />
          Phase 2: Content Collection
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="bg-green-50 border border-green-200 rounded-lg p-4 mb-6">
          <h4 className="font-medium text-green-800 mb-2">Collection Phase Active</h4>
          <p className="text-green-700 text-sm mb-3">
            Your themes are locked. Now gather content to meet your targets for each selected theme.
          </p>
          <div className="flex items-center gap-4 text-sm">
            <div className="flex items-center gap-1">
              <CheckCircle className="h-4 w-4 text-green-600" />
              <span className="text-green-700">{totalTargets} targets set</span>
            </div>
            <div className="flex items-center gap-1">
              <Clock className="h-4 w-4 text-green-600" />
              <span className="text-green-700">Week 1-6 Collection Period</span>
            </div>
          </div>
        </div>

        <p className="text-gray-600 mb-6">
          Gather content to meet your selected targets. Track progress and plan your Members' Night.
        </p>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Button 
            variant="outline" 
            onClick={() => setShowTargets(true)}
            data-testid="button-view-targets"
          >
            <Target className="h-4 w-4 mr-2" />
            View Targets
          </Button>
          <Button variant="outline" data-testid="button-plan-members-night">
            <Calendar className="h-4 w-4 mr-2" />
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