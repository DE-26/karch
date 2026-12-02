
import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
  HostListener,
  ViewChild,
  inject,
  signal
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { CoreApiService ,WorkflowDefinition} from '../../../service/CoreApiService/core-api-service';
import { UserService, ApiUser, UserListResult, UpdateUserRequest, UserListRequest, AuthGroup, AuthGroupUserResponse,GetAllPermissionsResponse ,UpdateAuthPermissionRequest, AddAuthGroupRequest,UpdateAuthGroupRequest} from '../../../service/UserService/user.service';
import { ToastService } from '../../../service/ToastService/toast-service';

type WorkflowNodeType = 'start' | 'approval' | 'gateway' | 'end';

type AssignmentType =
  | 'USER'
  | 'GROUP'
  | 'VARIABLE'
  | 'VARIABLE_LIST'
  | 'VARIABLE_LIST_PARALLEL';

const WORKFLOW_FEATURES = {
  createDefinition: true,
  retrieveDefinition: true,
  startNode: true,
  endNode: true,
  userApproval: true,
  groupAssignment: true,
  dynamicAssignment: true,
  sequentialApprovals: true,
  parallelApprovals: true,
  dynamicParallelApprovals: true,
  conditionalBranching: true,
  edgeDecisionLabels: true,

  // Not available in the current designer.
  xorGateway: false,
  inclusiveGateway: false,
  timersAndDelays: false,
  automaticServiceTasks: false,
  subworkflows: false,
  errorHandlingAndRetry: false
} as const;

type DecisionType = 'APPROVED' | 'REJECTED' | '';

interface EditorNode {
  id: string;
  type: WorkflowNodeType;
  position: { x: number; y: number };
  data: {
    label: string;
    assignment?: {
      type: AssignmentType;
      value: string;
    };
  };
}

interface EditorEdge {
  id: string;
  source: string;
  target: string;
  data?: {
    decision?: DecisionType;
  };
}

interface WorkflowTemplate {
  id: string;
  workflowName: string;
  workflowDesc: string;
  description: string;
  version: number;
  active: boolean;
  nodes: EditorNode[];
  edges: EditorEdge[];
  createdAt: string;
  updatedAt: string;
}
interface WorkflowDefinitionResponse {
  id: string;
  workflowName: string;
  description: string;
  version: number;
  active: boolean;
  createdAt: string;
  nodes: EditorNode[];
  edges: EditorEdge[];
}
interface Point {
  x: number;
  y: number;
}

interface WorkflowUser {
  id: number;
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
  status: string;
}

interface WorkflowGroupLocal {
  id: string;
  groupName: string;
  description: string;
  users: string[];
  isDummy?: boolean;
}

@Component({
  selector: 'app-workflow-designer',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './workflow-designer.component.html',
  styleUrl: './workflow-designer.component.scss'
})
export class WorkflowDesignerComponent {
private readonly router = inject(Router);
private readonly coreApi = inject(CoreApiService);
private readonly userService = inject(UserService);
private readonly toast = inject(ToastService);

  readonly features = WORKFLOW_FEATURES;

  @ViewChild('workflowCanvas')
  private workflowCanvas?: ElementRef<SVGSVGElement>;

  @ViewChild('workflowWorkspace')
  private workflowWorkspace?: ElementRef<HTMLElement>;

  readonly canvasWidth = 1400;
  readonly canvasHeight = 800;


  templates: WorkflowTemplate[] = [];
  nodes: EditorNode[] = [];
  edges: EditorEdge[] = [];

  workflowName = 'Untitled Workflow';
  description = '';
  activeId: string | null = null;
  
// Workflow group management (temporary frontend data)
// Workflow group management
showGroupModal = false;
workflowGroupTab: 'groups' | 'users' = 'groups';

workflowGroups: WorkflowGroupLocal[] = [];
workflowGroupsLoading = false;
workflowGroupsError = '';

newGroupName = '';
newGroupDescription = '';

selectedGroupId: string | null = null;

workflowGroupSearchTerm = '';
workflowGroupDropdownOpen = false;
workflowUserSearchTerm = '';
workflowGroupPendingDelete: WorkflowGroupLocal | null = null;

groupUsersLoading = false;
groupActionLoading = false;

// Real application users loaded from User Management API
workflowUsers: WorkflowUser[] = [];

workflowUsersLoading = false;
workflowUsersLoaded = false;
workflowUsersError = '';

selectedDummyUserIds: string[] = [];

  get isExistingWorkflow(): boolean {
    return this.activeId !== null;
  }
  selectedNodeId: string | null = null;
  selectedEdgeId: string | null = null;

  // Connection-drag state
  connectingSourceId: string | null = null;
  connectionPointer: Point | null = null;

  // Node-drag state
  private draggingNodeId: string | null = null;
  private dragOffset: Point = { x: 0, y: 0 };
  private pointerId: number | null = null;

  showJson = false;
  canvasFullView = false;
  private messageText = '';

  get message(): string {
    return this.messageText;
  }

  set message(value: string) {
    this.messageText = value;
    if (!value?.trim()) return;

    const normalized = value.toLowerCase();
    if (
      normalized.startsWith('loading ') ||
      normalized.startsWith('loaded ') ||
      normalized.includes('workflow(s) loaded') ||
      normalized.startsWith('new workflow created.')
    ) return;
    if (/failed|unable|could not|server response did not contain|error/.test(normalized)) {
      this.toast.error(value);
    } else if (/please |add at least|already exists|cannot be|must /.test(normalized)) {
      this.toast.warning(value);
    } else if (/successfully|created\.|saved successfully|loaded successfully|copied to clipboard|removed\.|added\./.test(normalized)) {
      this.toast.success(value);
    }
  }

  readonly leftPanelWidth = signal(300);
  readonly propertiesPanelWidth = signal(330);
  readonly resizing = signal<'left' | 'right' | null>(null);

  private readonly MIN_SIDE_PANEL_WIDTH = 240;
  private readonly MAX_SIDE_PANEL_WIDTH = 600;
  private readonly MIN_CANVAS_WIDTH = 400;
  private readonly SPLITTER_SPACE = 28;
private resizeStartX = 0;
private resizeStartWidth = 0;

constructor() {
  this.createNewWorkflow();
  this.loadWorkflowDefinitions();
  this.loadAllWorkflowUsers();
  this.loadWorkflowGroups();
}

  get selectedNode(): EditorNode | undefined {
    return this.nodes.find(node => node.id === this.selectedNodeId);
  }

  get selectedEdge(): EditorEdge | undefined {
    return this.edges.find(edge => edge.id === this.selectedEdgeId);
  }

  get jsonOutput(): string {
    return JSON.stringify(this.buildWorkflow(), null, 2);
  }

  get canvasViewBox(): string {
    return `0 0 ${this.canvasWidth} ${this.canvasHeight}`;
  }

  goBack(): void {
    this.router.navigate(['/settings']);
  }

  toggleCanvasFullView(): void {
    this.canvasFullView = !this.canvasFullView;
  }

 
startResize(event: MouseEvent, panel: 'left' | 'right'): void {
  event.preventDefault();

  this.resizing.set(panel);
  this.resizeStartX = event.clientX;
  this.resizeStartWidth =
    panel === 'left'
      ? this.leftPanelWidth()
      : this.propertiesPanelWidth();

  document.body.classList.add('resizing');

  document.addEventListener('mousemove', this.handleResizeMove);
  document.addEventListener('mouseup', this.handleResizeEnd);
}

private handleResizeMove = (event: MouseEvent): void => {
  const panel = this.resizing();

  if (!panel) return;

  const delta = event.clientX - this.resizeStartX;

  if (panel === 'left') {
    const maxWidth = Math.min(
      this.MAX_SIDE_PANEL_WIDTH,
      this.workflowWorkspace!.nativeElement.getBoundingClientRect().width
        - this.MIN_CANVAS_WIDTH
        - this.SPLITTER_SPACE
        - this.propertiesPanelWidth()
    );

    this.leftPanelWidth.set(
      this.clampPanelWidth(this.resizeStartWidth + delta, maxWidth)
    );
  } else {
    const maxWidth = Math.min(
      this.MAX_SIDE_PANEL_WIDTH,
      this.workflowWorkspace!.nativeElement.getBoundingClientRect().width
        - this.MIN_CANVAS_WIDTH
        - this.SPLITTER_SPACE
        - this.leftPanelWidth()
    );

    this.propertiesPanelWidth.set(
      this.clampPanelWidth(this.resizeStartWidth - delta, maxWidth)
    );
  }
};

private handleResizeEnd = (): void => {
  this.resizing.set(null);
  document.body.classList.remove('resizing');

  document.removeEventListener('mousemove', this.handleResizeMove);
  document.removeEventListener('mouseup', this.handleResizeEnd);
};

  private clampPanelWidth(width: number, maxWidth: number): number {
    return Math.max(
      this.MIN_SIDE_PANEL_WIDTH,
      Math.min(Math.max(this.MIN_SIDE_PANEL_WIDTH, maxWidth), width)
    );
  }

  private createId(): string {
    return globalThis.crypto?.randomUUID?.()
      ?? `wf-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }

private makeNode(
  type: WorkflowNodeType,
  label: string,
  x: number,
  y: number
): EditorNode {
  return {
    id: this.createId(),
    type,
    position: { x, y },
    data: {
      label,
      ...(type === 'approval'
        ? {
            assignment: {
              type: 'VARIABLE_LIST' as AssignmentType,
              value: 'approvers'
            }
          }
        : {})
    }
  };
}
  private makeEdge(source: string, target: string): EditorEdge {
    return {
      id: this.createId(),
      source,
      target
    };
  }

  createNewWorkflow(): void {
    this.activeId = null;
    this.workflowName = 'Untitled Workflow';
    this.description = '';
    this.selectedNodeId = null;
    this.selectedEdgeId = null;
    this.cancelConnection();

    this.nodes = [
      this.makeNode('start', 'Start', 90, 320),
      this.makeNode('approval', 'Review document', 390, 320),
      this.makeNode('end', 'End', 760, 320)
    ];

    this.edges = [
      this.makeEdge(this.nodes[0].id, this.nodes[1].id),
      this.makeEdge(this.nodes[1].id, this.nodes[2].id)
    ];

    this.message = 'New workflow created. Save it as a template.';
  }

  addNode(type: WorkflowNodeType): void {

      if (this.isExistingWorkflow) {
        this.message = 'Existing workflows cannot be modified. Create a new workflow instead.';
        return;
      }
    if (type === 'gateway' && !WORKFLOW_FEATURES.xorGateway) {
      this.message =
        'Gateway nodes are currently disabled because XOR gateway support is not implemented.';
      return;
    }
    const labels: Record<WorkflowNodeType, string> = {
      start: 'Start',
      approval: 'Review document',
      gateway: 'Decision',
      end: 'End'
    };
    const column = this.nodes.length % 3;
    const row = Math.floor(this.nodes.length / 3);

    const node = this.makeNode(
      type,
      labels[type],
      100 + column * 290,
      100 + row * 155
    );

    this.nodes = [...this.nodes, node];
    this.selectNode(node.id);
    this.message = `${labels[type]} node added. Drag its output handle to another node to connect it.`;
  }

  nodeWidth(node: EditorNode): number {
    return node.type === 'gateway' ? 112 : 200;
  }

  nodeHeight(node: EditorNode): number {
    return node.type === 'gateway' ? 112 : 100;
  }

  nodeCenterY(node: EditorNode): number {
    return node.position.y + this.nodeHeight(node) / 2;
  }

  private getNode(id: string | null): EditorNode | undefined {
    return this.nodes.find(node => node.id === id);
  }

  private sourcePoint(node: EditorNode): Point {
    return {
      x: node.position.x + this.nodeWidth(node),
      y: this.nodeCenterY(node)
    };
  }

  private targetPoint(node: EditorNode): Point {
    return {
      x: node.position.x,
      y: this.nodeCenterY(node)
    };
  }

  edgePath(edge: EditorEdge): string {
    const source = this.getNode(edge.source);
    const target = this.getNode(edge.target);

    if (!source || !target) return '';

    const a = this.sourcePoint(source);
    const b = this.targetPoint(target);
    const curve = Math.max(45, Math.abs(b.x - a.x) * 0.45);

    return `M ${a.x} ${a.y} C ${a.x + curve} ${a.y}, ${b.x - curve} ${b.y}, ${b.x} ${b.y}`;
  }

  edgeLabelX(edge: EditorEdge): number {
    const source = this.getNode(edge.source);
    const target = this.getNode(edge.target);

    if (!source || !target) return 0;

    return (this.sourcePoint(source).x + this.targetPoint(target).x) / 2;
  }

  edgeLabelY(edge: EditorEdge): number {
    const source = this.getNode(edge.source);
    const target = this.getNode(edge.target);

    if (!source || !target) return 0;

    return (this.nodeCenterY(source) + this.nodeCenterY(target)) / 2 - 10;
  }

  previewPath(): string {
    const source = this.getNode(this.connectingSourceId);
    const target = this.connectionPointer;

    if (!source || !target) return '';

    const a = this.sourcePoint(source);
    const curve = Math.max(45, Math.abs(target.x - a.x) * 0.45);

    return `M ${a.x} ${a.y} C ${a.x + curve} ${a.y}, ${target.x - curve} ${target.y}, ${target.x} ${target.y}`;
  }

  private svgPoint(event: PointerEvent): Point {
    const svg = this.workflowCanvas?.nativeElement;

    if (!svg) {
      return { x: event.clientX, y: event.clientY };
    }

    const matrix = svg.getScreenCTM();

    if (!matrix) {
      return { x: event.clientX, y: event.clientY };
    }

    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;

    const transformed = point.matrixTransform(matrix.inverse());

    return { x: transformed.x, y: transformed.y };
  }

  selectNode(id: string): void {
    this.selectedNodeId = id;
    this.selectedEdgeId = null;
  }

  startConnection(event: PointerEvent, sourceId: string): void {
    if (this.isExistingWorkflow) {
  this.message = 'Existing workflows cannot be modified. Create a new workflow instead.';
  return;
}
    event.preventDefault();
    event.stopPropagation();

    this.connectingSourceId = sourceId;
    this.selectedNodeId = sourceId;
    this.selectedEdgeId = null;
    this.connectionPointer = this.svgPoint(event);
    this.pointerId = event.pointerId;

    this.message = 'Drag the connection to a target node input handle.';
  }

  finishConnection(event: PointerEvent, targetId: string): void {
    if (this.isExistingWorkflow) {
  this.message = 'Existing workflows cannot be modified. Create a new workflow instead.';
  return;
}
    if (!this.connectingSourceId) return;

    event.preventDefault();
    event.stopPropagation();

    const sourceId = this.connectingSourceId;

    if (sourceId === targetId) {
      this.message = 'A node cannot connect to itself.';
      this.cancelConnection();
      return;
    }

    const duplicate = this.edges.some(
      edge => edge.source === sourceId && edge.target === targetId
    );

    if (duplicate) {
      this.message = 'These nodes are already connected.';
      this.cancelConnection();
      return;
    }

    this.edges = [
      ...this.edges,
      this.makeEdge(sourceId, targetId)
    ];

    this.selectedEdgeId = this.edges[this.edges.length - 1].id;
    this.selectedNodeId = null;

    this.cancelConnection();
    this.message = 'Connection created successfully.';
  }

  cancelConnection(): void {
    this.connectingSourceId = null;
    this.connectionPointer = null;
    this.pointerId = null;
  }

  beginNodeDrag(event: PointerEvent, node: EditorNode): void {

    if (this.isExistingWorkflow) {
      this.message = 'Existing workflows cannot be modified. Create a new workflow instead.';
      return;
    }
    if (event.button !== 0 || this.connectingSourceId) return;

    event.preventDefault();
    event.stopPropagation();

    this.selectNode(node.id);
    this.draggingNodeId = node.id;
    this.pointerId = event.pointerId;

    const point = this.svgPoint(event);

    this.dragOffset = {
      x: point.x - node.position.x,
      y: point.y - node.position.y
    };
  }

  @HostListener('window:pointermove', ['$event'])
  onPointerMove(event: PointerEvent): void {
    if (
      this.pointerId !== null &&
      event.pointerId !== this.pointerId
    ) {
      return;
    }

    if (this.connectingSourceId) {
      this.connectionPointer = this.svgPoint(event);
      return;
    }

    if (!this.draggingNodeId) return;

    const point = this.svgPoint(event);
    const node = this.getNode(this.draggingNodeId);

    if (!node) return;

    const width = this.nodeWidth(node);
    const height = this.nodeHeight(node);

    const x = Math.max(
      0,
      Math.min(this.canvasWidth - width, point.x - this.dragOffset.x)
    );

    const y = Math.max(
      0,
      Math.min(this.canvasHeight - height, point.y - this.dragOffset.y)
    );

    this.nodes = this.nodes.map(item =>
      item.id === this.draggingNodeId
        ? { ...item, position: { x, y } }
        : item
    );
  }

  @HostListener('window:pointerup', ['$event'])
  onPointerUp(event: PointerEvent): void {
    if (
      this.pointerId !== null &&
      event.pointerId !== this.pointerId
    ) {
      return;
    }

    this.draggingNodeId = null;
    this.pointerId = null;

    // A connection must finish on a target input handle.
    // Releasing elsewhere cancels it.
    if (this.connectingSourceId) {
      this.cancelConnection();
      this.message = 'Connection cancelled. Drag from an output handle to an input handle.';
    }
  }

  updateNodeLabel(id: string, label: string): void {

    if (this.isExistingWorkflow) {
  this.message = 'Existing workflows cannot be modified. Create a new workflow instead.';
  return;
}
    this.nodes = this.nodes.map(node =>
      node.id === id
        ? { ...node, data: { ...node.data, label } }
        : node
    );
  }

  updateAssignmentType(value: string): void {
  if (this.isExistingWorkflow) {
    this.message = 'Existing workflows cannot be modified. Create a new workflow instead.';
    return;
  }

  if (!this.selectedNodeId) return;

  const type = value as AssignmentType;

  // Set a suitable default value for the selected assignment mode.
  const defaultValue =
    type === 'VARIABLE_LIST' || type === 'VARIABLE_LIST_PARALLEL'
      ? 'approvers'
      : '';

  this.nodes = this.nodes.map(node => {
    if (node.id !== this.selectedNodeId || node.type !== 'approval') {
      return node;
    }

    return {
      ...node,
      data: {
        ...node.data,
        assignment: {
          type,
          value: defaultValue
        }
      }
    };
  });
}

  updateAssignmentValue(value: string): void {

    if (this.isExistingWorkflow) {
  this.message = 'Existing workflows cannot be modified. Create a new workflow instead.';
  return;
}
    if (!this.selectedNodeId) return;

    this.nodes = this.nodes.map(node => {
      if (node.id !== this.selectedNodeId || node.type !== 'approval') {
        return node;
      }

      return {
        ...node,
        data: {
          ...node.data,
          assignment: {
            type: node.data.assignment?.type ?? 'USER',
            value
          }
        }
      };
    });
  }

  selectEdge(id: string): void {
    this.selectedEdgeId = id;
    this.selectedNodeId = null;
    this.cancelConnection();
  }

  updateEdgeDecision(id: string, value: string): void {

    if (this.isExistingWorkflow) {
  this.message = 'Existing workflows cannot be modified. Create a new workflow instead.';
  return;
}
    const decision = value as DecisionType;

    this.edges = this.edges.map(edge =>
      edge.id === id
        ? {
            ...edge,
            data: {
              ...edge.data,
              decision: decision || undefined
            }
          }
        : edge
    );
  }

  deleteSelectedEdge(): void {

    if (this.isExistingWorkflow) {
  this.message = 'Existing workflows cannot be modified. Create a new workflow instead.';
  return;
}
    if (!this.selectedEdgeId) return;

    this.edges = this.edges.filter(
      edge => edge.id !== this.selectedEdgeId
    );

    this.selectedEdgeId = null;
    this.message = 'Connection removed.';
  }

  deleteEdge(id: string): void {

    if (this.isExistingWorkflow) {
  this.message = 'Existing workflows cannot be modified. Create a new workflow instead.';
  return;
}
    this.edges = this.edges.filter(edge => edge.id !== id);

    if (this.selectedEdgeId === id) {
      this.selectedEdgeId = null;
    }

    this.message = 'Connection removed.';
  }

  deleteSelectedNode(): void {

    if (this.isExistingWorkflow) {
  this.message = 'Existing workflows cannot be modified. Create a new workflow instead.';
  return;
}
    if (!this.selectedNodeId) return;

    const id = this.selectedNodeId;

    this.nodes = this.nodes.filter(node => node.id !== id);
    this.edges = this.edges.filter(
      edge => edge.source !== id && edge.target !== id
    );

    this.selectedNodeId = null;
    this.selectedEdgeId = null;
    this.cancelConnection();

    this.message = 'Node and its connected edges removed.';
  }

  private buildWorkflow(): WorkflowTemplate {
    const now = new Date().toISOString();
    const existing = this.templates.find(item => item.id === this.activeId);

    return {
      id: this.activeId ?? this.createId(),
      workflowName: this.workflowName.trim() || 'Untitled Workflow',
      workflowDesc: this.description.trim(),
      description: this.description.trim(),
      version: existing?.version ?? 1,
      active: false,
      nodes: this.nodes.map(node => ({
        ...node,
        position: { ...node.position },
        data: {
          ...node.data,
          ...(node.data.assignment
            ? { assignment: { ...node.data.assignment } }
            : {})
        }
      })),
      edges: this.edges.map(edge => ({
        ...edge,
        ...(edge.data ? { data: { ...edge.data } } : {})
      })),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now
    };
  }


saveTemplate(): void {

  if (this.isExistingWorkflow) {
  this.message =
    'Existing workflows cannot be renamed or modified. Create a new workflow instead.';
  return;
}
  const workflowName = this.workflowName.trim();
  const duplicateWorkflow = this.templates.find(template =>
    template.workflowName.trim().toLowerCase() ===
      workflowName.toLowerCase() &&
    template.id !== this.activeId
  );

  if (duplicateWorkflow) {
    this.message =
      `A workflow named "${workflowName}" already exists. Please use a different name.`;
    return;
  }
  if (!workflowName) {
    this.message = 'Please enter a workflow name.';
    return;
  }

  if (this.nodes.length === 0) {
    this.message = 'Add at least one workflow node.';
    return;
  }
  const validationError = this.validateWorkflowForSave();

  if (validationError) {
    this.message = validationError;
    return;
  }

  const request = {
    workflowName,
    description: this.description.trim(),
    nodes: this.nodes.map(node => ({
      ...node,
      position: { ...node.position },
      data: {
        ...node.data,
        ...(node.data.assignment
          ? {
              assignment: {
                ...node.data.assignment,
                type: node.data.assignment.type,
                value: node.data.assignment.value.trim()
              }
            }
          : {})
      }
    })),
    edges: this.edges.map(edge => ({
      ...edge,
      ...(edge.data ? { data: { ...edge.data } } : {})
    }))
  };

  this.message = 'Saving workflow to server...';
  console.log('[Workflow Designer] Save button clicked');

  console.log('[Workflow Designer] Request payload:', request);
  this.coreApi.createWorkflowDefinition(request).subscribe({
  next: response => {
    console.log('Workflow definition created:', response);

    const savedTemplate = this.responseToTemplate(response, this.nodes);

    this.activeId = savedTemplate.id;
    this.workflowName = savedTemplate.workflowName;
    this.description = savedTemplate.description;

    const existingIndex = this.templates.findIndex(
      template =>
        template.id === this.activeId ||
        template.workflowName.trim().toLowerCase() ===
          savedTemplate.workflowName.trim().toLowerCase()
    );

    if (existingIndex >= 0) {
      this.templates = this.templates.map((template, index) =>
        index === existingIndex ? savedTemplate : template
      );
    } else {
      this.templates = [...this.templates, savedTemplate];
    }

    this.message =
      `Workflow "${savedTemplate.workflowName}" saved successfully.`;
  },

  error: (error: any) => {
    console.error('Failed to save workflow definition:', error);

    this.message =
      error?.error?.message ||
      error?.error?.detail ||
      'Failed to save workflow. Please check the server logs.';
  }
});
}


  loadTemplate(workflow: WorkflowTemplate): void {
    this.activeId = workflow.id;
    this.workflowName = workflow.workflowName;
    this.description = workflow.description ?? workflow.workflowDesc ?? '';

    this.nodes = workflow.nodes.map(node => ({
      ...node,
      position: { ...node.position },
      data: {
        ...node.data,
        ...(node.data.assignment
          ? { assignment: { ...node.data.assignment } }
          : {})
      }
    }));

    this.edges = workflow.edges.map(edge => ({
      ...edge,
      ...(edge.data ? { data: { ...edge.data } } : {})
    }));

    this.selectedNodeId = null;
    this.selectedEdgeId = null;
    this.cancelConnection();

    this.message = `Loaded "${workflow.workflowName}".`;
  }

duplicateTemplate(): void {
  const original = this.buildWorkflow();
  const idMap = new Map<string, string>();

  const duplicateNodes = original.nodes.map(node => {
    const id = this.createId();
    idMap.set(node.id, id);

    return {
      ...node,
      id,
      position: {
        x: Math.min(
          node.position.x + 35,
          this.canvasWidth - this.nodeWidth(node)
        ),
        y: Math.min(
          node.position.y + 35,
          this.canvasHeight - this.nodeHeight(node)
        )
      }
    };
  });

  const now = new Date().toISOString();

  const duplicate: WorkflowTemplate = {
    ...original,
    id: this.createId(),
    workflowName: `${original.workflowName} (Copy)`,
    version: 1,
    createdAt: now,
    updatedAt: now,
    nodes: duplicateNodes,
    edges: original.edges.map(edge => ({
      ...edge,
      id: this.createId(),
      source: idMap.get(edge.source) ?? edge.source,
      target: idMap.get(edge.target) ?? edge.target
    }))
  };

  this.loadTemplate(duplicate);
  this.activeId = null;
  this.workflowName = duplicate.workflowName;
  this.message =
    'Workflow copied into the editor. Save it to create a new definition.';
}
    getNodeName(id: string): string {
    const node = this.nodes.find(item => item.id === id);
    return node?.data.label || node?.type || id;
    }


  exportJson(): void {
    const blob = new Blob(
      [this.jsonOutput],
      { type: 'application/json;charset=utf-8' }
    );

    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');

    anchor.href = url;
    anchor.download =
      `${(this.workflowName || 'workflow').replace(/[^a-z0-9_-]/gi, '_')}.json`;

    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  async copyJson(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.jsonOutput);
      this.message = 'Workflow JSON copied to clipboard.';
    } catch {
      this.message = 'Clipboard unavailable. Use Export JSON instead.';
    }
  }

private responseToTemplate(
  response: WorkflowDefinition,
  currentNodes: EditorNode[] = []
): WorkflowTemplate {
  const positions = new Map(
    currentNodes.map(node => [node.id, node.position])
  );

  const now = new Date().toISOString();

  return {
    id: response.id ?? this.createId(),
    workflowName: response.workflowName,
    workflowDesc: response.description ?? '',
    description: response.description ?? '',
    version: response.version ?? 1,
    active: response.active ?? false,
    createdAt: response.createdAt ?? now,
    updatedAt: response.createdAt ?? now,

    nodes: (response.nodes ?? []).map((node): EditorNode => {
    const assignment = node.data?.assignment;

    return {
      id: node.id,
      type: node.type as WorkflowNodeType,
      position: positions.get(node.id) ?? node.position ?? { x: 100, y: 100 },
      data: {
        label: node.data?.label ?? node.type,
        ...(assignment
          ? {
              assignment: {
                type: assignment.type as AssignmentType,
                value: assignment.value ?? ''
              }
            }
          : {})
      }
    };
  }),

    edges: (response.edges ?? []).map(edge => ({
      ...edge,
      data: edge.data
        ? { decision: edge.data.decision as DecisionType }
        : undefined
    }))
  };
}
loadWorkflowDefinition(workflowName: string): void {
  const name = workflowName.trim();

  if (!name) {
    this.message = 'Enter a workflow name to load.';
    return;
  }

  this.coreApi.getWorkflowDefinition(name).subscribe({
    next: response => {
      const template = this.responseToTemplate(response);

      const existingIndex = this.templates.findIndex(
        item => item.workflowName === template.workflowName
      );

      if (existingIndex >= 0) {
        this.templates = this.templates.map((item, index) =>
          index === existingIndex ? template : item
        );
      } else {
        this.templates = [...this.templates, template];
      }

      this.loadTemplate(template);
    },
    error: (error: any) => {
      console.error('Failed to load workflow definition:', error);

      this.message =
        error?.error?.message ||
        error?.error?.detail ||
        `Unable to load workflow "${name}".`;
    }
  });
}

loadWorkflowFromServer(workflowName: string): void {
  this.message = `Loading "${workflowName}"...`;

  this.coreApi.getWorkflowDefinition(workflowName).subscribe({
    next: response => {
      const template = this.responseToTemplate(response, []);

      const existingIndex = this.templates.findIndex(
        item => item.workflowName === template.workflowName
      );

      if (existingIndex >= 0) {
        this.templates = this.templates.map((item, index) =>
          index === existingIndex ? template : item
        );
      } else {
        this.templates = [...this.templates, template];
      }

      this.loadTemplate(template);
      this.message = `Loaded "${template.workflowName}" from the server.`;
    },
    error: (error: any) => {
      console.error('Failed to load workflow:', error);

      this.message =
        error?.error?.message ||
        `Could not load workflow "${workflowName}".`;
    }
  });
}


private validateWorkflowForSave(): string | null {
  if (this.nodes.some(node => node.type === 'gateway')) {
    return 'Gateway nodes are disabled until gateway support is implemented.';
  }

  const nodeIds = new Set(this.nodes.map(node => node.id));

  for (const edge of this.edges) {
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) {
      return 'A connection references a node that does not exist.';
    }

    if (
      edge.data?.decision &&
      !this.features.edgeDecisionLabels
    ) {
      return 'Decision labels are currently disabled.';
    }
  }

  for (const node of this.nodes) {
    if (node.type !== 'approval') {
      continue;
    }

    const assignment = node.data.assignment;

    if (!assignment?.type || !assignment.value?.trim()) {
      return `Please configure the assignment for "${node.data.label}".`;
    }

    if (
      assignment.type === 'GROUP' &&
      assignment.value.trim().length === 0
    ) {
      return `Please enter an existing workflow group name for "${node.data.label}".`;
    }

    if (
      ![
        'USER',
        'GROUP',
        'VARIABLE',
        'VARIABLE_LIST',
        'VARIABLE_LIST_PARALLEL'
      ].includes(assignment.type)
    ) {
      return `Unsupported assignment mode on "${node.data.label}".`;
    }
  }

  return null;
}

loadWorkflowDefinitions(): void {
  this.message = 'Loading saved workflows...';

  this.coreApi.getWorkflowDefinitions().subscribe({
    next: (response: WorkflowDefinition[]) => {
      console.log('[Workflow Designer] All workflow definitions:', response);

      this.templates = (response ?? []).map(workflow =>
        this.responseToTemplate(workflow, [])
      );

      if (this.templates.length > 0) {
        this.message = `${this.templates.length} workflow(s) loaded successfully.`;

        // Load the first workflow into the canvas.
        this.loadTemplate(this.templates[0]);
      } else {
        this.createNewWorkflow();
        this.message = 'No saved workflows found. Create your first workflow.';
      }
    },

    error: (error: any) => {
      console.error(
        '[Workflow Designer] Failed to load workflow definitions:',
        error
      );

      this.message =
        error?.error?.message ||
        error?.error?.detail ||
        'Failed to load saved workflows.';
    }
  });
}


openGroupModal(): void {
  this.showGroupModal = true;
  this.workflowGroupTab = 'groups';
  this.selectedGroupId = null;
  this.newGroupName = '';
  this.newGroupDescription = '';

  this.workflowGroupSearchTerm = '';
  this.workflowGroupDropdownOpen = false;
  this.workflowUserSearchTerm = '';

  this.loadWorkflowGroups();
}

closeGroupModal(): void {
  this.showGroupModal = false;
  this.selectedGroupId = null;
  this.workflowGroupDropdownOpen = false;
  this.workflowGroupPendingDelete = null;
}

createWorkflowGroup(): void {
  const groupName = this.newGroupName.trim();

  if (!groupName) {
    this.message = 'Please enter a group name.';
    return;
  }

  const duplicate = this.workflowGroups.some(
    group => group.groupName.toLowerCase() === groupName.toLowerCase()
  );

  if (duplicate) {
    this.message = 'A group with this name already exists.';
    return;
  }

  this.groupActionLoading = true;
  this.message = 'Creating workflow group...';

  this.coreApi.createWorkflowGroup({
    groupName,
    description: this.newGroupDescription.trim()
  }).subscribe({
    next: (response: any) => {
      console.log('[Workflow Groups] Group created:', response);

      // The backend must return the created group's UUID.
      const groupId = response?.id ?? response?.groupId;

      if (!groupId) {
        console.error(
          '[Workflow Groups] Group creation response has no ID:',
          response
        );

        this.groupActionLoading = false;
        this.message =
          'The group may have been created, but the server response did not contain its ID.';
        return;
      }

      const newGroup: WorkflowGroupLocal = {
        id: String(groupId),
        groupName: response?.groupName ?? groupName,
        description: response?.description ?? this.newGroupDescription.trim(),
        users: [],
        isDummy: false
      };

      // Keep the dummy groups and append the real group.
      this.workflowGroups = [
        ...this.workflowGroups,
        newGroup
      ];

      this.selectedGroupId = newGroup.id;
      this.newGroupName = '';
      this.newGroupDescription = '';

      this.groupActionLoading = false;
      this.message = `Group "${newGroup.groupName}" created successfully.`;

      this.loadWorkflowGroupUsers(newGroup.id);
    },

    error: (error: any) => {
      console.error('[Workflow Groups] Create failed:', error);

      this.groupActionLoading = false;
      this.message =
        error?.error?.message ||
        error?.error?.detail ||
        'Failed to create workflow group.';
    }
  });
}

selectWorkflowGroup(group: WorkflowGroupLocal): void {
  this.selectedGroupId = group.id;

  // Dummy groups are only placeholders.
  // Do not send their fake IDs to the backend.
  if (group.isDummy) {
    this.groupUsersLoading = false;
    return;
  }

  this.loadWorkflowGroupUsers(group.id);
}

manageUsersForGroup(group: WorkflowGroupLocal): void {
  this.selectWorkflowGroup(group);
  this.workflowGroupTab = 'users';
  this.workflowGroupDropdownOpen = false;
  this.workflowGroupSearchTerm = '';
  this.workflowUserSearchTerm = '';
}

loadWorkflowGroupUsers(groupId: string): void {
  this.groupUsersLoading = true;

  this.coreApi.getWorkflowGroupUsers(groupId).subscribe({
    next: (userIds: string[]) => {
      console.log(
        '[Workflow Groups] Users loaded for group:',
        groupId,
        userIds
      );

      this.workflowGroups = this.workflowGroups.map(group =>
        group.id === groupId
          ? { ...group, users: userIds ?? [] }
          : group
      );

      this.groupUsersLoading = false;
    },

    error: (error: any) => {
      console.error(
        '[Workflow Groups] Failed to load group users:',
        error
      );

      this.groupUsersLoading = false;
      this.message =
        error?.error?.message ||
        error?.error?.detail ||
        'Failed to load group members.';
    }
  });
}

toggleGroupUser(
  groupId: string,
  userId: string,
  checked: boolean
): void {
  const group = this.workflowGroups.find(
    item => item.id === groupId
  );

  if (!group || group.isDummy) {
    return;
  }

  if (this.groupActionLoading) {
    return;
  }

  this.groupActionLoading = true;

  const request$ = checked
    ? this.coreApi.addWorkflowGroupUser(groupId, userId)
    : this.coreApi.removeWorkflowGroupUser(groupId, userId);

  request$.subscribe({
    next: () => {
      this.workflowGroups = this.workflowGroups.map(item => {
        if (item.id !== groupId) {
          return item;
        }

        const users = checked
          ? [...new Set([...item.users, userId])]
          : item.users.filter(id => id !== userId);

        return { ...item, users };
      });

      this.groupActionLoading = false;

      this.message = checked
        ? 'User added to the group successfully.'
        : 'User removed from the group successfully.';
    },

    error: (error: any) => {
      console.error(
        '[Workflow Groups] Failed to update group member:',
        error
      );

      this.groupActionLoading = false;
      this.message =
        error?.error?.message ||
        error?.error?.detail ||
        'Failed to update group membership.';

      // Refresh the members from the backend.
      this.loadWorkflowGroupUsers(groupId);
    }
  });
}

deleteWorkflowGroup(groupId: string): void {
  const group = this.workflowGroups.find(
    item => item.id === groupId
  );

  if (!group || group.isDummy) {
    return;
  }

  this.workflowGroupPendingDelete = group;
}

cancelDeleteWorkflowGroup(): void {
  this.workflowGroupPendingDelete = null;
}

confirmDeleteWorkflowGroup(): void {
  const group = this.workflowGroupPendingDelete;
  if (!group || this.groupActionLoading) return;

  const groupId = group.id;
  this.workflowGroupPendingDelete = null;

  this.groupActionLoading = true;

  this.coreApi.deleteWorkflowGroup(groupId).subscribe({
    next: () => {
      this.workflowGroups = this.workflowGroups.filter(
        item => item.id !== groupId
      );

      if (this.selectedGroupId === groupId) {
        this.selectedGroupId = null;
      }
      this.workflowGroupSearchTerm = '';

      this.groupActionLoading = false;
      this.message = `Group "${group.groupName}" deleted successfully.`;
    },

    error: (error: any) => {
      console.error(
        '[Workflow Groups] Delete failed:',
        error
      );

      this.groupActionLoading = false;
      this.message =
        error?.error?.message ||
        error?.error?.detail ||
        'Failed to delete workflow group.';
    }
  });
}

get selectedWorkflowGroup(): WorkflowGroupLocal | undefined {
  return this.workflowGroups.find(
    group => group.id === this.selectedGroupId
  );
}

get assignedWorkflowUser(): WorkflowUser | undefined {
  const assignment = this.selectedNode?.data.assignment;
  const username = assignment?.type === 'USER'
    ? assignment.value?.trim().toLowerCase()
    : '';

  if (!username) return undefined;

  return this.workflowUsers.find(user =>
    user.userId.toLowerCase() === username ||
    user.email.toLowerCase() === username
  );
}

get matchingWorkflowUsers(): WorkflowUser[] {
  const assignment = this.selectedNode?.data.assignment;
  const search = assignment?.type === 'USER'
    ? assignment.value?.trim().toLowerCase() ?? ''
    : '';

  if (!search) return [];

  return this.workflowUsers
    .filter(user =>
      user.userId.toLowerCase().includes(search) ||
      user.firstName.toLowerCase().includes(search) ||
      user.lastName.toLowerCase().includes(search) ||
      `${user.firstName} ${user.lastName}`.toLowerCase().includes(search) ||
      user.email.toLowerCase().includes(search)
    )
    .slice(0, 5);
}


get filteredWorkflowGroups(): WorkflowGroupLocal[] {
  const search = this.workflowGroupSearchTerm.trim().toLowerCase();

  if (!search) {
    return this.workflowGroups;
  }

  return this.workflowGroups.filter(group =>
    group.groupName.toLowerCase().includes(search) ||
    (group.description ?? '').toLowerCase().includes(search)
  );
}

get filteredWorkflowUsers(): WorkflowUser[] {
  const search = this.workflowUserSearchTerm.trim().toLowerCase();

  if (!search) {
    return this.workflowUsers;
  }

  return this.workflowUsers.filter(user => {
    const fullName = `${user.firstName} ${user.lastName}`.toLowerCase();

    return (
      fullName.includes(search) ||
      user.userId.toLowerCase().includes(search) ||
      user.email.toLowerCase().includes(search)
    );
  });
}

onWorkflowGroupChange(groupId: string): void {
  this.workflowUserSearchTerm = '';
  this.workflowGroupDropdownOpen = false;
  this.workflowGroupSearchTerm = '';

  if (!groupId) {
    this.selectedGroupId = null;
    return;
  }

  const group = this.workflowGroups.find(
    item => item.id === groupId
  );

  if (group) {
    this.selectWorkflowGroup(group);
  }
}
private loadAllWorkflowUsers(): void {
  const allUsers: WorkflowUser[] = [];

  this.workflowUsersLoading = true;
  this.workflowUsersLoaded = false;
  this.workflowUsersError = '';

  const loadPage = (start: number): void => {

    const request: UserListRequest = {
      start,
      limit: 10
    };

    this.userService.getUsers(request).subscribe({

      next: (result: UserListResult) => {

        const pageUsers: WorkflowUser[] = (result.users ?? []).map(
          (user: ApiUser) => ({
            id: user.id,
            userId: user.userId,
            firstName: user.firstName,
            lastName: user.lastName,
            email: user.email,
            status: user.status
          })
        );

        allUsers.push(...pageUsers);

        console.log(
          '[Workflow Designer] Users loaded:',
          allUsers.length,
          '/',
          result.totalRecords
        );

        // Load the next page if there are more users.
        if (allUsers.length < result.totalRecords) {
          loadPage(start + 10);
          return;
        }

        this.workflowUsers = allUsers;
        this.workflowUsersLoading = false;
        this.workflowUsersLoaded = true;

        console.log(
          '[Workflow Designer] All users loaded:',
          this.workflowUsers
        );
      },

      error: (error: any) => {

        console.error(
          '[Workflow Designer] Failed to load users:',
          error
        );

        this.workflowUsers = [];
        this.workflowUsersLoading = false;
        this.workflowUsersLoaded = true;

        this.workflowUsersError =
          error?.error?.message ||
          error?.error?.detail ||
          'Unable to load application users.';
      }

    });
  };

  loadPage(0);
}

loadWorkflowGroups(): void {
  this.workflowGroupsLoading = true;
  this.workflowGroupsError = '';

  this.coreApi.getAllWorkflowGroups().subscribe({
    next: (response: any[]) => {
      console.log('[Workflow Groups] Loaded groups:', response);

      this.workflowGroups = (response ?? []).map(group => ({
        id: String(group.id),
        groupName: group.groupName,
        description: group.description ?? '',
        users: [],
        isDummy: false
      }));

      this.workflowGroupsLoading = false;

      // Select the first real group if available.
      if (this.workflowGroups.length > 0) {
        this.selectedGroupId = this.workflowGroups[0].id;
        this.loadWorkflowGroupMembershipCounts();
      } else {
        this.selectedGroupId = null;
      }
    },

    error: (error: any) => {
      console.error('[Workflow Groups] Failed to load groups:', error);

      this.workflowGroups = [];
      this.selectedGroupId = null;
      this.workflowGroupsLoading = false;

      this.workflowGroupsError =
        error?.error?.message ||
        error?.error?.detail ||
        'Unable to load workflow groups.';
    }
  });
}

private loadWorkflowGroupMembershipCounts(): void {
  for (const group of this.workflowGroups) {
    this.coreApi.getWorkflowGroupUsers(group.id).subscribe({
      next: (userIds: string[]) => {
        this.workflowGroups = this.workflowGroups.map(current =>
          current.id === group.id
            ? { ...current, users: userIds ?? [] }
            : current
        );
      },
      error: error => {
        console.error(
          `[Workflow Groups] Failed to load members for ${group.groupName}:`,
          error
        );
      }
    });
  }
}
}
