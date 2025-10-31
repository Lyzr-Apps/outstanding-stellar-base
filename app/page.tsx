'use client'

import { useState, useRef } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { Progress } from '@/components/ui/progress'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ChevronDown, Menu, X, Upload, Play, CheckCircle, AlertCircle, Clock, Send, Edit2, Eye, Trash2, Download, Filter, Search, BarChart3, History, Settings } from 'lucide-react'
import parseLLMJson from '@/utils/jsonParser'

// Types
interface Lead {
  id: string
  lead_name: string
  company_name: string
  email: string
  status: 'pending' | 'enriched' | 'draft_ready' | 'approved' | 'sent' | 'failed'
  enriched_data?: any
  email_draft?: any
  delivery_status?: string
  sent_timestamp?: string
  gmail_message_id?: string
}

interface Campaign {
  id: string
  name: string
  created_at: string
  status: 'in_progress' | 'review' | 'approved' | 'completed'
  total_leads: number
  sent_count: number
  leads: Lead[]
  campaign_summary?: any
  average_engagement_score?: number
}

// Main App Component
export default function AISDRApp() {
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [currentView, setCurrentView] = useState<'dashboard' | 'campaigns' | 'review'>('dashboard')
  const [campaigns, setCampaigns] = useState<Campaign[]>([])
  const [activeCampaign, setActiveCampaign] = useState<Campaign | null>(null)
  const [leads, setLeads] = useState<Lead[]>([])
  const [isProcessing, setIsProcessing] = useState(false)
  const [processingProgress, setProcessingProgress] = useState(0)
  const [editingLeadId, setEditingLeadId] = useState<string | null>(null)
  const [editingDraft, setEditingDraft] = useState<any>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Handle CSV Upload
  const handleCSVUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = (e) => {
      const csv = e.target?.result as string
      const lines = csv.split('\n').filter(line => line.trim())
      const headers = lines[0].split(',').map(h => h.trim())

      const uploadedLeads: Lead[] = lines.slice(1).map((line, idx) => {
        const values = line.split(',').map(v => v.trim())
        const leadObj: Record<string, string> = {}
        headers.forEach((header, i) => {
          leadObj[header] = values[i] || ''
        })

        return {
          id: `lead-${Date.now()}-${idx}`,
          lead_name: leadObj['name'] || leadObj['Lead Name'] || 'Unknown',
          company_name: leadObj['company'] || leadObj['Company'] || 'Unknown',
          email: leadObj['email'] || leadObj['Email'] || '',
          status: 'pending'
        }
      })

      setLeads(uploadedLeads)

      // Create new campaign
      const newCampaign: Campaign = {
        id: `campaign-${Date.now()}`,
        name: `Campaign - ${new Date().toLocaleDateString()}`,
        created_at: new Date().toISOString(),
        status: 'in_progress',
        total_leads: uploadedLeads.length,
        sent_count: 0,
        leads: uploadedLeads
      }

      setActiveCampaign(newCampaign)
      setCampaigns([newCampaign, ...campaigns])
      setCurrentView('campaigns')
    }
    reader.readAsText(file)
  }

  // Orchestrate Campaign with Lead Campaign Manager Agent
  const orchestrateCampaign = async () => {
    if (!activeCampaign || activeCampaign.leads.length === 0) {
      alert('Please upload leads first')
      return
    }

    setIsProcessing(true)
    setProcessingProgress(0)

    try {
      // Step 1: Enrichment (10-30%)
      setProcessingProgress(15)
      const leadsForEnrichment = activeCampaign.leads.map(lead => ({
        lead_name: lead.lead_name,
        company_name: lead.company_name,
        email: lead.email
      }))

      const enrichResponse = await fetch('/api/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: `Enrich these leads with company, role, news and pain-point data:\n${JSON.stringify(leadsForEnrichment)}`,
          agent_id: '6904e589cb70cd01d307d64f'
        })
      })

      let enrichedLeads: Lead[] = [...activeCampaign.leads]
      if (enrichResponse.ok) {
        const enrichData = await enrichResponse.json()
        const enrichedResult = parseLLMJson(enrichData.response || enrichData.raw_response || '', {})

        if (enrichedResult.enriched_leads) {
          enrichedLeads = activeCampaign.leads.map((lead, idx) => {
            const enrichedInfo = enrichedResult.enriched_leads?.[idx]
            return {
              ...lead,
              status: 'enriched' as const,
              enriched_data: enrichedInfo?.enriched_data || {}
            }
          })
        }
      }
      setLeads(enrichedLeads)
      setProcessingProgress(40)

      // Step 2: Email Personalization (40-70%)
      setProcessingProgress(50)
      const emailResponse = await fetch('/api/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: `Generate personalized email drafts for these enriched leads:\n${JSON.stringify(enrichedLeads.slice(0, 5))}`,
          agent_id: '6904e596e26dd0e0368536c0'
        })
      })

      let emailLeads: Lead[] = enrichedLeads
      if (emailResponse.ok) {
        const emailData = await emailResponse.json()
        const emailResult = parseLLMJson(emailData.response || emailData.raw_response || '', {})

        if (emailResult.email_drafts) {
          emailLeads = enrichedLeads.map((lead, idx) => {
            const draft = emailResult.email_drafts?.[idx]
            return {
              ...lead,
              status: 'draft_ready' as const,
              email_draft: draft?.email_draft || { subject: '', body: '', estimated_engagement_score: 0 }
            }
          })
        }
      }
      setLeads(emailLeads)
      setProcessingProgress(70)

      // Step 3: Campaign Manager Orchestration (70-100%)
      setProcessingProgress(85)
      const campaignResponse = await fetch('/api/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: `Orchestrate campaign for these leads with enrichment and personalized emails:\n${JSON.stringify(emailLeads.slice(0, 3))}`,
          agent_id: '6904e5ebcb70cd01d307d654'
        })
      })

      if (campaignResponse.ok) {
        const campaignData = await campaignResponse.json()
        const campaignResult = parseLLMJson(campaignData.response || campaignData.raw_response || '', {})

        const updatedCampaign: Campaign = {
          ...activeCampaign,
          status: 'review',
          leads: emailLeads,
          campaign_summary: campaignResult.campaign_summary,
          average_engagement_score: campaignResult.campaign_summary?.average_engagement_score || 0
        }

        setActiveCampaign(updatedCampaign)
        setCampaigns(campaigns.map(c => c.id === updatedCampaign.id ? updatedCampaign : c))
        setCurrentView('review')
      }

      setProcessingProgress(100)
    } catch (error) {
      console.error('Campaign orchestration error:', error)
      alert('Error processing campaign. Please try again.')
    } finally {
      setIsProcessing(false)
    }
  }

  // Send Emails via Delivery Agent
  const sendApprovedEmails = async () => {
    if (!activeCampaign) return

    const approvedLeads = activeCampaign.leads.filter(l => l.status === 'approved')
    if (approvedLeads.length === 0) {
      alert('No leads marked for approval')
      return
    }

    setIsProcessing(true)
    setProcessingProgress(0)

    try {
      const deliveryPayload = approvedLeads.map(lead => ({
        lead_name: lead.lead_name,
        company_name: lead.company_name,
        email: lead.email,
        email_draft: lead.email_draft
      }))

      setProcessingProgress(50)

      const deliveryResponse = await fetch('/api/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: `Send these approved personalized emails via Gmail:\n${JSON.stringify(deliveryPayload)}`,
          agent_id: '6904e5b4de7c6b951ae05f91'
        })
      })

      if (deliveryResponse.ok) {
        const deliveryData = await deliveryResponse.json()
        const deliveryResult = parseLLMJson(deliveryData.response || deliveryData.raw_response || '', {})

        // Update leads with delivery status
        const updatedLeads = activeCampaign.leads.map((lead, idx) => {
          const deliveryDetail = deliveryResult.delivery_details?.[idx]
          if (deliveryDetail && approvedLeads.some(al => al.id === lead.id)) {
            return {
              ...lead,
              status: deliveryDetail.delivery_status === 'Sent' ? 'sent' : 'failed',
              delivery_status: deliveryDetail.delivery_status,
              sent_timestamp: deliveryDetail.sent_timestamp,
              gmail_message_id: deliveryDetail.gmail_message_id
            }
          }
          return lead
        })

        const updatedCampaign: Campaign = {
          ...activeCampaign,
          status: 'completed',
          leads: updatedLeads,
          sent_count: updatedLeads.filter(l => l.status === 'sent').length
        }

        setActiveCampaign(updatedCampaign)
        setCampaigns(campaigns.map(c => c.id === updatedCampaign.id ? updatedCampaign : c))
      }

      setProcessingProgress(100)
    } catch (error) {
      console.error('Email delivery error:', error)
      alert('Error sending emails. Please try again.')
    } finally {
      setIsProcessing(false)
    }
  }

  const updateLeadDraft = (leadId: string, updatedDraft: any) => {
    const updatedLeads = leads.map(lead =>
      lead.id === leadId ? { ...lead, email_draft: updatedDraft } : lead
    )
    setLeads(updatedLeads)

    if (activeCampaign) {
      const updatedCampaign = {
        ...activeCampaign,
        leads: updatedLeads
      }
      setActiveCampaign(updatedCampaign)
      setCampaigns(campaigns.map(c => c.id === updatedCampaign.id ? updatedCampaign : c))
    }

    setEditingLeadId(null)
    setEditingDraft(null)
  }

  const toggleLeadApproval = (leadId: string) => {
    const updatedLeads = leads.map(lead =>
      lead.id === leadId
        ? { ...lead, status: lead.status === 'approved' ? 'draft_ready' : 'approved' }
        : lead
    )
    setLeads(updatedLeads)

    if (activeCampaign) {
      const updatedCampaign = {
        ...activeCampaign,
        leads: updatedLeads
      }
      setActiveCampaign(updatedCampaign)
      setCampaigns(campaigns.map(c => c.id === updatedCampaign.id ? updatedCampaign : c))
    }
  }

  return (
    <div className="flex h-screen bg-gray-50">
      {/* Sidebar */}
      <aside
        className={`${
          sidebarOpen ? 'w-64' : 'w-0'
        } transition-all duration-300 bg-blue-900 text-white flex flex-col overflow-hidden`}
      >
        <div className="p-6 border-b border-blue-800">
          <h1 className="text-xl font-bold">AISDRApp</h1>
          <p className="text-blue-200 text-sm">Sales Intelligence Platform</p>
        </div>

        <nav className="flex-1 p-4 space-y-2">
          <NavItem
            icon={BarChart3}
            label="Dashboard"
            active={currentView === 'dashboard'}
            onClick={() => setCurrentView('dashboard')}
          />
          <NavItem
            icon={History}
            label="Campaigns"
            active={currentView === 'campaigns'}
            onClick={() => setCurrentView('campaigns')}
          />
          <NavItem
            icon={Edit2}
            label="Review Dashboard"
            active={currentView === 'review'}
            onClick={() => setCurrentView('review')}
          />
          <NavItem
            icon={Settings}
            label="Settings"
            active={false}
            onClick={() => {}}
          />
        </nav>

        <div className="p-4 border-t border-blue-800">
          <p className="text-blue-200 text-xs">Connected Agents: 4/4</p>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top Navigation */}
        <header className="bg-white border-b border-gray-200 px-8 py-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="p-2 hover:bg-gray-100 rounded-lg"
            >
              {sidebarOpen ? <X size={24} /> : <Menu size={24} />}
            </button>
            <div>
              <h2 className="text-2xl font-bold text-gray-900">
                {currentView === 'dashboard' && 'Dashboard'}
                {currentView === 'campaigns' && 'Campaign Management'}
                {currentView === 'review' && 'Review & Approval'}
              </h2>
              <p className="text-sm text-gray-600">
                {activeCampaign?.name || 'Select or create a campaign'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="relative">
              <Search className="absolute left-3 top-3 text-gray-400" size={18} />
              <Input
                type="text"
                placeholder="Search leads..."
                className="pl-10 w-48"
              />
            </div>
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="outline" size="sm">
                  <Filter size={18} className="mr-2" />
                  Filters
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Filter Leads</DialogTitle>
                  <DialogDescription>Refine your lead list by status and metrics</DialogDescription>
                </DialogHeader>
                <div className="space-y-4 py-4">
                  <div>
                    <label className="text-sm font-medium">Status</label>
                    <div className="space-y-2 mt-2">
                      {['pending', 'enriched', 'draft_ready', 'approved', 'sent'].map(status => (
                        <label key={status} className="flex items-center gap-2">
                          <input type="checkbox" className="w-4 h-4" defaultChecked />
                          <span className="text-sm capitalize">{status.replace('_', ' ')}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </header>

        {/* Content Area */}
        <main className="flex-1 overflow-auto">
          {currentView === 'dashboard' && (
            <DashboardView
              campaigns={campaigns}
              onUpload={handleCSVUpload}
              fileInputRef={fileInputRef}
              onCreateCampaign={(campaign) => {
                setActiveCampaign(campaign)
                setCurrentView('campaigns')
              }}
            />
          )}

          {currentView === 'campaigns' && (
            <CampaignsView
              activeCampaign={activeCampaign}
              leads={leads}
              isProcessing={isProcessing}
              processingProgress={processingProgress}
              onOrchestrate={orchestrateCampaign}
              onUpload={handleCSVUpload}
              fileInputRef={fileInputRef}
            />
          )}

          {currentView === 'review' && activeCampaign && (
            <ReviewDashboard
              campaign={activeCampaign}
              leads={leads}
              isProcessing={isProcessing}
              processingProgress={processingProgress}
              editingLeadId={editingLeadId}
              editingDraft={editingDraft}
              onEditLead={(leadId, draft) => {
                setEditingLeadId(leadId)
                setEditingDraft(draft)
              }}
              onUpdateDraft={updateLeadDraft}
              onToggleApproval={toggleLeadApproval}
              onSendEmails={sendApprovedEmails}
            />
          )}
        </main>
      </div>
    </div>
  )
}

// Components
function NavItem({
  icon: Icon,
  label,
  active,
  onClick
}: {
  icon: any
  label: string
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
        active
          ? 'bg-blue-700 text-white'
          : 'text-blue-100 hover:bg-blue-800'
      }`}
    >
      <Icon size={20} />
      <span>{label}</span>
    </button>
  )
}

function DashboardView({
  campaigns,
  onUpload,
  fileInputRef,
  onCreateCampaign
}: {
  campaigns: Campaign[]
  onUpload: (e: React.ChangeEvent<HTMLInputElement>) => void
  fileInputRef: React.RefObject<HTMLInputElement>
  onCreateCampaign: (campaign: Campaign) => void
}) {
  const totalLeads = campaigns.reduce((sum, c) => sum + c.total_leads, 0)
  const totalSent = campaigns.reduce((sum, c) => sum + c.sent_count, 0)
  const avgEngagement = campaigns.length > 0
    ? (campaigns.reduce((sum, c) => sum + (c.average_engagement_score || 0), 0) / campaigns.length).toFixed(2)
    : '0'

  return (
    <div className="p-8 space-y-8">
      {/* Metrics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <MetricCard
          title="Total Leads"
          value={totalLeads.toString()}
          icon={BarChart3}
          color="blue"
        />
        <MetricCard
          title="Emails Sent"
          value={totalSent.toString()}
          icon={Send}
          color="green"
        />
        <MetricCard
          title="Avg Engagement"
          value={avgEngagement}
          icon={Eye}
          color="purple"
        />
        <MetricCard
          title="Active Campaigns"
          value={campaigns.filter(c => c.status !== 'completed').length.toString()}
          icon={Clock}
          color="orange"
        />
      </div>

      {/* Quick Upload Section */}
      <Card>
        <CardHeader>
          <CardTitle>Quick Start: Upload Lead List</CardTitle>
          <CardDescription>CSV format: name, company, email</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="border-2 border-dashed border-gray-300 rounded-lg p-12 text-center hover:border-blue-500 hover:bg-blue-50 transition-colors cursor-pointer"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="mx-auto mb-4 text-gray-400" size={48} />
            <p className="text-gray-900 font-medium mb-2">Click to upload CSV</p>
            <p className="text-gray-600 text-sm">or drag and drop</p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              onChange={onUpload}
              className="hidden"
            />
          </div>
        </CardContent>
      </Card>

      {/* Recent Campaigns */}
      {campaigns.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Recent Campaigns</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {campaigns.slice(0, 5).map(campaign => (
                <CampaignCard
                  key={campaign.id}
                  campaign={campaign}
                  onClick={() => onCreateCampaign(campaign)}
                />
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

function MetricCard({
  title,
  value,
  icon: Icon,
  color
}: {
  title: string
  value: string
  icon: any
  color: 'blue' | 'green' | 'purple' | 'orange'
}) {
  const colorClasses = {
    blue: 'bg-blue-50 text-blue-700 border-blue-200',
    green: 'bg-green-50 text-green-700 border-green-200',
    purple: 'bg-purple-50 text-purple-700 border-purple-200',
    orange: 'bg-orange-50 text-orange-700 border-orange-200'
  }

  return (
    <Card className={`border ${colorClasses[color]}`}>
      <CardContent className="pt-6">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-sm font-medium text-gray-600">{title}</p>
            <p className="text-3xl font-bold mt-2">{value}</p>
          </div>
          <Icon className="text-gray-400" size={32} />
        </div>
      </CardContent>
    </Card>
  )
}

function CampaignCard({ campaign, onClick }: { campaign: Campaign; onClick: () => void }) {
  const statusColors = {
    'in_progress': 'bg-blue-100 text-blue-800',
    'review': 'bg-yellow-100 text-yellow-800',
    'approved': 'bg-green-100 text-green-800',
    'completed': 'bg-gray-100 text-gray-800'
  }

  return (
    <div
      onClick={onClick}
      className="flex items-center justify-between p-4 border border-gray-200 rounded-lg hover:shadow-md cursor-pointer transition-shadow"
    >
      <div className="flex-1">
        <h3 className="font-medium text-gray-900">{campaign.name}</h3>
        <p className="text-sm text-gray-600">
          {campaign.total_leads} leads · {campaign.sent_count} sent
        </p>
      </div>
      <Badge className={statusColors[campaign.status]}>
        {campaign.status.replace('_', ' ')}
      </Badge>
    </div>
  )
}

function CampaignsView({
  activeCampaign,
  leads,
  isProcessing,
  processingProgress,
  onOrchestrate,
  onUpload,
  fileInputRef
}: {
  activeCampaign: Campaign | null
  leads: Lead[]
  isProcessing: boolean
  processingProgress: number
  onOrchestrate: () => void
  onUpload: (e: React.ChangeEvent<HTMLInputElement>) => void
  fileInputRef: React.RefObject<HTMLInputElement>
}) {
  if (!activeCampaign) {
    return (
      <div className="p-8">
        <Card>
          <CardHeader>
            <CardTitle>No Campaign Selected</CardTitle>
            <CardDescription>Upload a CSV to start a new campaign</CardDescription>
          </CardHeader>
          <CardContent>
            <div
              className="border-2 border-dashed border-gray-300 rounded-lg p-12 text-center hover:border-blue-500 hover:bg-blue-50 transition-colors cursor-pointer"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="mx-auto mb-4 text-gray-400" size={48} />
              <p className="text-gray-900 font-medium mb-2">Click to upload CSV</p>
              <p className="text-gray-600 text-sm">or drag and drop</p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv"
                onChange={onUpload}
                className="hidden"
              />
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  const pendingLeads = leads.filter(l => l.status === 'pending').length
  const enrichedLeads = leads.filter(l => ['enriched', 'draft_ready', 'approved', 'sent'].includes(l.status)).length

  return (
    <div className="p-8 space-y-6">
      {/* Campaign Header */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-xl font-bold text-gray-900">{activeCampaign.name}</h3>
          <p className="text-sm text-gray-600">
            Created {new Date(activeCampaign.created_at).toLocaleDateString()}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="default" disabled={leads.length === 0 || isProcessing}>
                {isProcessing ? `Processing... ${processingProgress}%` : 'Start Orchestration'}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Start Campaign Orchestration?</AlertDialogTitle>
                <AlertDialogDescription>
                  This will enrich {leads.length} leads and generate personalized email drafts for your review.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogAction onClick={onOrchestrate}>
                Continue
              </AlertDialogAction>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>

      {isProcessing && (
        <Card>
          <CardContent className="pt-6">
            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <p className="text-sm font-medium">Processing campaign...</p>
                <p className="text-sm text-gray-600">{processingProgress}%</p>
              </div>
              <Progress value={processingProgress} className="h-2" />
            </div>
          </CardContent>
        </Card>
      )}

      {/* Campaign Stats */}
      <div className="grid grid-cols-3 gap-4">
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-gray-600">Total Leads</p>
            <p className="text-3xl font-bold text-gray-900 mt-2">{leads.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-gray-600">Pending</p>
            <p className="text-3xl font-bold text-orange-600 mt-2">{pendingLeads}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-gray-600">Processed</p>
            <p className="text-3xl font-bold text-green-600 mt-2">{enrichedLeads}</p>
          </CardContent>
        </Card>
      </div>

      {/* Leads Table */}
      <Card>
        <CardHeader>
          <CardTitle>Campaign Leads</CardTitle>
          <CardDescription>All leads in this campaign with their current status</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="border rounded-lg overflow-hidden">
            <Table>
              <TableHeader className="bg-gray-50">
                <TableRow>
                  <TableHead>Lead Name</TableHead>
                  <TableHead>Company</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {leads.map(lead => (
                  <TableRow key={lead.id}>
                    <TableCell className="font-medium">{lead.lead_name}</TableCell>
                    <TableCell>{lead.company_name}</TableCell>
                    <TableCell className="text-blue-600 text-sm">{lead.email}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className={getStatusBadgeClass(lead.status)}>
                        {lead.status.replace('_', ' ')}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Button variant="ghost" size="sm">
                        View Details
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

function ReviewDashboard({
  campaign,
  leads,
  isProcessing,
  processingProgress,
  editingLeadId,
  editingDraft,
  onEditLead,
  onUpdateDraft,
  onToggleApproval,
  onSendEmails
}: {
  campaign: Campaign
  leads: Lead[]
  isProcessing: boolean
  processingProgress: number
  editingLeadId: string | null
  editingDraft: any
  onEditLead: (leadId: string, draft: any) => void
  onUpdateDraft: (leadId: string, draft: any) => void
  onToggleApproval: (leadId: string) => void
  onSendEmails: () => void
}) {
  const approvedCount = leads.filter(l => l.status === 'approved').length
  const draftReadyCount = leads.filter(l => ['draft_ready', 'approved'].includes(l.status)).length

  const selectedLead = leads.find(l => l.id === editingLeadId)

  return (
    <div className="p-8 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-xl font-bold text-gray-900">Email Review & Approval</h3>
          <p className="text-sm text-gray-600">{approvedCount} of {draftReadyCount} approved for sending</p>
        </div>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button
              variant="default"
              disabled={approvedCount === 0 || isProcessing}
              size="lg"
            >
              <Send className="mr-2" size={18} />
              {isProcessing ? `Sending... ${processingProgress}%` : 'Send Approved Emails'}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Send {approvedCount} Approved Emails?</AlertDialogTitle>
              <AlertDialogDescription>
                This will send all approved emails through Gmail. This action cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogAction onClick={onSendEmails}>Send Emails</AlertDialogAction>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
          </AlertDialogContent>
        </AlertDialog>
      </div>

      {isProcessing && (
        <Card>
          <CardContent className="pt-6">
            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <p className="text-sm font-medium">Sending emails...</p>
                <p className="text-sm text-gray-600">{processingProgress}%</p>
              </div>
              <Progress value={processingProgress} className="h-2" />
            </div>
          </CardContent>
        </Card>
      )}

      {/* Campaign Summary */}
      {campaign.campaign_summary && (
        <Card className="bg-blue-50 border-blue-200">
          <CardContent className="pt-6">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <p className="text-sm text-gray-600">Total Leads Processed</p>
                <p className="text-2xl font-bold text-gray-900">
                  {campaign.campaign_summary.total_leads || leads.length}
                </p>
              </div>
              <div>
                <p className="text-sm text-gray-600">Processing Time</p>
                <p className="text-lg font-semibold text-gray-900">
                  {campaign.campaign_summary.processing_time || 'Completed'}
                </p>
              </div>
              <div>
                <p className="text-sm text-gray-600">Avg Engagement Score</p>
                <p className="text-2xl font-bold text-green-600">
                  {(campaign.campaign_summary.average_engagement_score || 0).toFixed(2)}
                </p>
              </div>
              <div>
                <p className="text-sm text-gray-600">Data Quality</p>
                <Badge className="mt-1">
                  {campaign.campaign_summary.data_quality || 'High'}
                </Badge>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Split View: List and Details */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Leads List */}
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle className="text-lg">Leads Ready for Review</CardTitle>
            <CardDescription>{draftReadyCount} total</CardDescription>
          </CardHeader>
          <CardContent>
            <ScrollArea className="h-96">
              <div className="space-y-2 pr-4">
                {leads
                  .filter(l => ['draft_ready', 'approved'].includes(l.status))
                  .map(lead => (
                    <button
                      key={lead.id}
                      onClick={() => onEditLead(lead.id, lead.email_draft)}
                      className={`w-full text-left p-3 rounded-lg border transition-all ${
                        editingLeadId === lead.id
                          ? 'border-blue-500 bg-blue-50'
                          : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                      }`}
                    >
                      <p className="font-medium text-sm text-gray-900">{lead.lead_name}</p>
                      <p className="text-xs text-gray-600">{lead.company_name}</p>
                      <div className="mt-2 flex items-center gap-2">
                        <Badge
                          variant="outline"
                          className={getStatusBadgeClass(lead.status)}
                        >
                          {lead.status.replace('_', ' ')}
                        </Badge>
                        {lead.email_draft?.estimated_engagement_score && (
                          <Badge variant="secondary">
                            {(lead.email_draft.estimated_engagement_score * 100).toFixed(0)}%
                          </Badge>
                        )}
                      </div>
                    </button>
                  ))}
              </div>
            </ScrollArea>
          </CardContent>
        </Card>

        {/* Email Draft Editor */}
        <Card className="lg:col-span-2">
          {selectedLead && editingDraft ? (
            <div>
              <CardHeader className="border-b">
                <div className="flex items-start justify-between">
                  <div>
                    <CardTitle>{selectedLead.lead_name}</CardTitle>
                    <CardDescription>{selectedLead.company_name}</CardDescription>
                  </div>
                  <Button
                    variant={selectedLead.status === 'approved' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => onToggleApproval(selectedLead.id)}
                  >
                    {selectedLead.status === 'approved' ? (
                      <>
                        <CheckCircle className="mr-2" size={16} />
                        Approved
                      </>
                    ) : (
                      <>
                        <CheckCircle className="mr-2" size={16} />
                        Approve
                      </>
                    )}
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="space-y-6 pt-6">
                {/* Enriched Data */}
                {selectedLead.enriched_data && (
                  <div className="bg-gray-50 p-4 rounded-lg">
                    <h4 className="font-medium text-sm text-gray-900 mb-2">Enriched Lead Data</h4>
                    <div className="space-y-2 text-sm">
                      {selectedLead.enriched_data.company_info && (
                        <p className="text-gray-700">
                          <span className="font-medium">Company:</span> {JSON.stringify(selectedLead.enriched_data.company_info).substring(0, 100)}...
                        </p>
                      )}
                      {selectedLead.enriched_data.recent_news && selectedLead.enriched_data.recent_news.length > 0 && (
                        <p className="text-gray-700">
                          <span className="font-medium">Recent News:</span> {selectedLead.enriched_data.recent_news.length} items found
                        </p>
                      )}
                      {selectedLead.enriched_data.pain_points && selectedLead.enriched_data.pain_points.length > 0 && (
                        <p className="text-gray-700">
                          <span className="font-medium">Pain Points:</span> {selectedLead.enriched_data.pain_points.join(', ')}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Subject Line */}
                <div>
                  <label className="block text-sm font-medium text-gray-900 mb-2">
                    Email Subject
                  </label>
                  <Input
                    value={editingDraft.subject || ''}
                    onChange={(e) =>
                      setEditingDraft({ ...editingDraft, subject: e.target.value })
                    }
                    className="text-base"
                    placeholder="Email subject line"
                  />
                </div>

                {/* Email Body */}
                <div>
                  <label className="block text-sm font-medium text-gray-900 mb-2">
                    Email Body
                  </label>
                  <Textarea
                    value={editingDraft.body || ''}
                    onChange={(e) =>
                      setEditingDraft({ ...editingDraft, body: e.target.value })
                    }
                    className="font-mono text-sm"
                    rows={10}
                    placeholder="Email body text"
                  />
                </div>

                {/* Metadata */}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-sm text-gray-600">Tone</p>
                    <p className="font-medium text-gray-900">{editingDraft.tone || 'Professional'}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-600">Engagement Score</p>
                    <p className="font-medium text-gray-900">
                      {(editingDraft.estimated_engagement_score * 100).toFixed(0)}%
                    </p>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex gap-2 pt-4 border-t">
                  <Button
                    onClick={() => onUpdateDraft(selectedLead.id, editingDraft)}
                    variant="default"
                  >
                    Save Changes
                  </Button>
                  <Button
                    onClick={() => {
                      onToggleApproval(selectedLead.id)
                      onUpdateDraft(selectedLead.id, editingDraft)
                    }}
                    variant="outline"
                  >
                    Save & Approve
                  </Button>
                </div>
              </CardContent>
            </div>
          ) : (
            <CardContent className="pt-12 text-center">
              <Eye className="mx-auto text-gray-300 mb-3" size={48} />
              <p className="text-gray-600">Select a lead from the list to review and edit email draft</p>
            </CardContent>
          )}
        </Card>
      </div>

      {/* Sent Emails History */}
      {leads.some(l => l.status === 'sent') && (
        <Card>
          <CardHeader>
            <CardTitle>Sent Emails</CardTitle>
            <CardDescription>
              {leads.filter(l => l.status === 'sent').length} emails successfully delivered
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="border rounded-lg overflow-hidden">
              <Table>
                <TableHeader className="bg-gray-50">
                  <TableRow>
                    <TableHead>Lead</TableHead>
                    <TableHead>Company</TableHead>
                    <TableHead>Delivery Status</TableHead>
                    <TableHead>Sent At</TableHead>
                    <TableHead>Message ID</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {leads
                    .filter(l => l.status === 'sent')
                    .map(lead => (
                      <TableRow key={lead.id}>
                        <TableCell className="font-medium">{lead.lead_name}</TableCell>
                        <TableCell>{lead.company_name}</TableCell>
                        <TableCell>
                          <Badge className="bg-green-100 text-green-800">Sent</Badge>
                        </TableCell>
                        <TableCell className="text-sm text-gray-600">
                          {lead.sent_timestamp
                            ? new Date(lead.sent_timestamp).toLocaleString()
                            : 'N/A'}
                        </TableCell>
                        <TableCell className="text-sm text-gray-600 font-mono">
                          {lead.gmail_message_id?.substring(0, 12)}...
                        </TableCell>
                      </TableRow>
                    ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

function getStatusBadgeClass(status: string) {
  const classes = {
    pending: 'bg-gray-100 text-gray-800',
    enriched: 'bg-blue-100 text-blue-800',
    draft_ready: 'bg-yellow-100 text-yellow-800',
    approved: 'bg-green-100 text-green-800',
    sent: 'bg-green-100 text-green-800',
    failed: 'bg-red-100 text-red-800'
  }
  return classes[status as keyof typeof classes] || classes.pending
}
