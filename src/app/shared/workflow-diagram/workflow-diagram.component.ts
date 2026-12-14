import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import { AppDatePipe } from '../app-date.pipe';
import {
  WorkflowDefinition,
  WorkflowEdge,
  WorkflowInstance,
  WorkflowNode,
  WorkflowTask
} from '../../../service/CoreApiService/core-api-service';

type WorkflowOutcome = 'APPROVED' | 'REJECTED';
type WorkflowDiagramInstance = Omit<WorkflowInstance, 'tasks'> & {
  tasks?: WorkflowTask[];
};

interface DiagramNode extends WorkflowNode {
  task?: WorkflowTask;
  outcome?: WorkflowOutcome;
  branch?: WorkflowOutcome;
  completedAt?: string | null;
  receivedAt?: string | null;
}

interface DiagramEdge extends WorkflowEdge {
  active?: boolean;
  label?: string;
}

@Component({
  selector: 'app-workflow-diagram',
  standalone: true,
  imports: [CommonModule, AppDatePipe],
  templateUrl: './workflow-diagram.component.html',
  styleUrl: './workflow-diagram.component.scss'
})
export class WorkflowDiagramComponent {
  @Input() definition: WorkflowDefinition | null = null;
  @Input() workflow: WorkflowDiagramInstance | null = null;

  readonly nodeWidth = 155;
  readonly nodeHeight = 105;
  readonly endWidth = 130;
  readonly endHeight = 60;

  get nodes(): DiagramNode[] {
    const definition = this.definition;
    const workflow = this.workflow;
    if (!definition || !workflow) return [];

    const tasks = [...(workflow.tasks ?? [])]
      .filter(task => !['start', 'end'].includes(String(task.nodeName).toLowerCase()))
      .sort((a, b) => Number(a.sequenceNo) - Number(b.sequenceNo));
    if (this.isParallelWorkflow(workflow)) {
      return this.getParallelNodes(definition, workflow, tasks);
    }
    const start = definition.nodes.find(node => node.type === 'start');
    const approval = definition.nodes.find(node => node.type === 'approval' || node.id === 'serialApproval');
    const ends = definition.nodes.filter(node => node.type === 'end');
    const outcome = this.getOutcome(workflow, tasks);
    const nodes: DiagramNode[] = [];

    if (start) {
      nodes.push({
        ...start,
        id: 'visual-start',
        position: { x: 40, y: 125 },
        data: { ...start.data, label: start.data?.label || 'Start' }
      });
    }

    const approvalX = 250;
    const approvalSpacing = 190;
    tasks.forEach((task, index) => nodes.push({
      id: `visual-approver-${task.sequenceNo}`,
      type: 'approval',
      position: { x: approvalX + index * approvalSpacing, y: 110 },
      data: {
        label: task.assignedTo || task.nodeName || `Approver ${task.sequenceNo}`,
        status: task.status,
        assignment: {
          type: task.assignmentType || 'USER',
          value: task.assignmentValue || task.assignedTo || 'Not assigned'
        }
      },
      task,
      completedAt: task.completedAt,
      receivedAt: this.getSerialReceivedAt(task, index, tasks)
    }));

    if (!tasks.length && approval) {
      nodes.push({
        ...approval,
        id: 'visual-approval',
        type: 'approval',
        position: { x: approvalX, y: 110 },
        data: { ...approval.data, label: approval.data?.label || 'Approval' }
      });
    }

    const endX = approvalX + Math.max(tasks.length - 1, 0) * approvalSpacing + 230;
    ends.forEach((node, index) => {
      const rawLabel = String(node.data?.label ?? node.id);
      const branch = this.outcomeFromText(`${rawLabel} ${node.id}`);
      const y = branch === 'APPROVED'
        ? 65
        : branch === 'REJECTED'
          ? 165
          : 70 + index * 90;
      const isSelectedOutcome = !!outcome && outcome === branch;

      nodes.push({
        ...node,
        id: `visual-end-${node.id}`,
        position: { x: endX, y },
        data: {
          ...node.data,
          label: node.data?.label || node.id,
          status: isSelectedOutcome
            ? outcome === 'REJECTED' ? 'REJECTED' : 'COMPLETED'
            : node.data?.status
        },
        outcome: isSelectedOutcome ? outcome : undefined,
        branch: branch ?? undefined,
        completedAt: isSelectedOutcome ? workflow.updatedAt : undefined
      });
    });

    return nodes;
  }

get edges(): DiagramEdge[] {
  const nodes = this.nodes;
  const workflow = this.workflow;

  if (!workflow || !nodes.length) {
    return [];
  }

  if (this.isParallelWorkflow(workflow)) {
    return this.getParallelEdges(nodes, workflow);
  }

  const start = nodes.find(node => node.type === 'start');
  const approvals = nodes.filter(node => node.type === 'approval');
  const ends = nodes.filter(node => node.type === 'end');

  const outcome = this.getOutcome(
    workflow,
    [...(workflow.tasks ?? [])]
  );

  const edges: DiagramEdge[] = [];

  /*
   * START → FIRST APPROVER
   *
   * Once the first task has been created, this path
   * is considered active.
   */
  if (start && approvals.length) {
    const firstTask = approvals[0].task;

    edges.push({
      id: 'visual-start-first-approval',
      source: start.id,
      target: approvals[0].id,
      active: !!firstTask
    });
  }

  /*
   * APPROVER → APPROVER
   *
   * The line becomes active when the previous approver
   * has completed their task.
   */
  for (let i = 0; i < approvals.length - 1; i++) {
    const currentTask = approvals[i].task;

    edges.push({
      id: `visual-approval-${i}`,
      source: approvals[i].id,
      target: approvals[i + 1].id,
      active:
        currentTask?.status === 'COMPLETED'
        || currentTask?.status === 'REJECTED'
    });
  }

  /*
   * LAST APPROVER → END
   */
  const last = approvals[approvals.length - 1];

  if (last) {
    for (const terminal of ends) {
      const decision = this.outcomeFromText(
        `${terminal.data.label ?? ''} ${terminal.id}`
      );

      if (!decision) {
        continue;
      }

      edges.push({
        id: `visual-final-${decision.toLowerCase()}`,
        source: last.id,
        target: terminal.id,
        data: { decision },
        active: decision === outcome
      });
    }
  }

  return edges;
}

  private isParallelWorkflow(workflow: WorkflowDiagramInstance): boolean {
    return String(workflow.workflowName ?? '').toUpperCase().includes('PARALLEL');
  }

  private getParallelNodes(
    definition: WorkflowDefinition,
    workflow: WorkflowDiagramInstance,
    tasks: WorkflowTask[]
  ): DiagramNode[] {
    const start = definition.nodes.find(node => node.type === 'start');
    const ends = definition.nodes.filter(node => node.type === 'end');
    const visibleTasks = tasks.length ? tasks : [{
      id: 'parallel-placeholder', nodeName: 'Approver', sequenceNo: 1,
      assignedTo: null, assignmentType: null, assignmentValue: null,
      status: 'WAITING', decision: null, comments: null, createdAt: '', completedAt: null
    } as WorkflowTask];
    const centerY = 90 + (visibleTasks.length - 1) * 60;
    const rowGap = 120;
    const nodes: DiagramNode[] = [];
    console.log('get parallel nodes');
    if (start) {
      nodes.push({
        ...start, id: 'parallel-visual-start',
        position: { x: 35, y: centerY - this.nodeHeight / 2 },
        data: { ...start.data, label: start.data?.label || 'Start' }
      });
    }

    nodes.push({
      id: 'parallel-visual-split', type: 'gateway',
      position: { x: 230, y: centerY - 38 },
      data: { label: 'Split' }
    });

    visibleTasks.forEach((task, index) => {
      const y = centerY - ((visibleTasks.length - 1) * rowGap) / 2 - this.nodeHeight / 2 + index * rowGap;
      nodes.push({
        id: `parallel-visual-approver-${task.sequenceNo}`,
        type: 'approval',
        position: { x: 345, y },
        data: {
          label: task.assignedTo || task.nodeName || `Approver ${task.sequenceNo}`,
          status: task.status,
          assignment: {
            type: task.assignmentType || 'USER',
            value: task.assignmentValue || task.assignedTo || 'Not assigned'
          }
        },
        task,
        completedAt: task.completedAt
      });
    });

    nodes.push({
      id: 'parallel-visual-join', type: 'gateway',
      position: { x: 590, y: centerY - 38 },
      data: { label: 'Join' }
    });

    const terminalTemplates: WorkflowNode[] = ends.length ? ends : [
      { id: 'approved', type: 'end', position: { x: 0, y: 0 }, data: { label: 'Approved' } },
      { id: 'rejected', type: 'end', position: { x: 0, y: 0 }, data: { label: 'Rejected' } }
    ];
    const outcome = this.getOutcome(workflow, tasks);
    terminalTemplates.forEach((node, index) => {
      const rawLabel = String(node.data?.label ?? node.id);
      const branch = this.outcomeFromText(`${rawLabel} ${node.id}`)
        ?? (index === 0 ? 'APPROVED' : 'REJECTED');
      const selected = outcome === branch;
      nodes.push({
        ...node,
        id: `parallel-visual-end-${branch.toLowerCase()}`,
        position: {
          x: 810,
          y: centerY + (branch === 'APPROVED' ? -70 : 70) - this.endHeight / 2
        },
        data: {
          ...node.data,
          label: node.data?.label || (branch === 'APPROVED' ? 'Approved' : 'Rejected'),
          status: selected ? branch === 'APPROVED' ? 'COMPLETED' : 'REJECTED' : node.data?.status
        },
        outcome: selected ? branch : undefined,
        branch,
        completedAt: selected ? workflow.updatedAt : undefined
      });
    });

    return nodes;
  }

  private getParallelEdges(
  nodes: DiagramNode[],
  workflow: WorkflowDiagramInstance
): DiagramEdge[] {

  const start = nodes.find(
    node => node.id === 'parallel-visual-start'
  );

  const split = nodes.find(
    node => node.id === 'parallel-visual-split'
  );

  const join = nodes.find(
    node => node.id === 'parallel-visual-join'
  );

  const approvers = nodes.filter(
    node => node.type === 'approval'
  );

  const approved = nodes.find(
    node =>
      node.type === 'end' &&
      node.branch === 'APPROVED'
  );

  const rejected = nodes.find(
    node =>
      node.type === 'end' &&
      node.branch === 'REJECTED'
  );

  const outcome = this.getOutcome(
    workflow,
    workflow.tasks ?? []
  );

  const edges: DiagramEdge[] = [];

  /*
   * START → FORK
   *
   * Once the workflow has tasks, the workflow
   * has reached the fork.
   */
  if (start && split) {
    edges.push({
      id: 'parallel-start-split',
      source: start.id,
      target: split.id,
      active: approvers.some(
        approver => !!approver.task
      )
    });
  }

  /*
   * FORK → APPROVERS
   *
   * Show the branch as active once that approver's
   * task has been created.
   */
  approvers.forEach((approver, index) => {

    if (split) {
      edges.push({
        id: `parallel-split-${index}`,
        source: split.id,
        target: approver.id,
        active: !!approver.task
      });
    }

    /*
     * APPROVER → JOIN
     *
     * Green when completed.
     * Red when rejected.
     * Grey while waiting/pending.
     */
    if (join) {

      const status =
        String(approver.task?.status ?? '').toUpperCase();

      const decision =
        this.outcomeFromText(
          approver.task?.decision ?? ''
        );

      const isCompleted =
        status === 'COMPLETED';

      const isRejected =
        status === 'REJECTED' ||
        decision === 'REJECTED';

      edges.push({
        id: `parallel-join-${index}`,
        source: approver.id,
        target: join.id,

        active:
          isCompleted ||
          isRejected,

        data: {
          decision: decision ?? undefined
        }
      });
    }
  });

  /*
   * JOIN → APPROVED
   */
  if (join && approved) {
    edges.push({
      id: 'parallel-approved',
      source: join.id,
      target: approved.id,
      data: {
        decision: 'APPROVED'
      },
      label: 'ALL APPROVED',
      active: outcome === 'APPROVED'
    });
  }

  /*
   * JOIN → REJECTED
   */
  if (join && rejected) {
    edges.push({
      id: 'parallel-rejected',
      source: join.id,
      target: rejected.id,
      data: {
        decision: 'REJECTED'
      },
      label: 'ANY REJECTED',
      active: outcome === 'REJECTED'
    });
  }

  return edges;
}

  get viewBox(): string {
    const nodes = this.nodes;
    if (!nodes.length) return '0 0 900 300';
    const padX = 55;
    const padY = 45;
    const minX = Math.min(...nodes.map(node => node.position.x));
    const minY = Math.min(...nodes.map(node => node.position.y));
    const maxX = Math.max(...nodes.map(node => node.position.x + this.getNodeWidth(node)));
    const maxY = Math.max(...nodes.map(node => node.position.y + this.getNodeHeight(node)));
    return `${minX - padX} ${minY - padY} ${Math.max(760, maxX - minX + padX * 2)} ${Math.max(240, maxY - minY + padY * 2)}`;
  }

  getNodeWidth(node: WorkflowNode): number {
    if (node.type === 'end') return this.endWidth;
    if (node.type === 'gateway') return 76;
    return this.nodeWidth;
  }

  getNodeHeight(node: WorkflowNode): number {
    if (node.type === 'end') return this.endHeight;
    if (node.type === 'gateway') return 76;
    return this.nodeHeight;
  }

  approverName(node: DiagramNode): string {
    return node.task?.assignedTo?.trim()
      || node.task?.assignmentValue?.trim()
      || node.task?.nodeName?.trim()
      || node.data.label
      || 'Not assigned';
  }

  edgePath(edge: WorkflowEdge): string {
    const source = this.nodes.find(node => node.id === edge.source);
    const target = this.nodes.find(node => node.id === edge.target);
    if (!source || !target) return '';
    const sx = source.position.x + this.getNodeWidth(source);
    const sy = source.position.y + this.getNodeHeight(source) / 2;
    const tx = target.position.x;
    const ty = target.position.y + this.getNodeHeight(target) / 2;
    const offset = Math.max(35, Math.abs(tx - sx) * 0.45);
    return `M ${sx} ${sy} C ${sx + offset} ${sy}, ${tx - offset} ${ty}, ${tx} ${ty}`;
  }

  edgeLabelX(edge: WorkflowEdge): number {
    const source = this.nodes.find(node => node.id === edge.source);
    const target = this.nodes.find(node => node.id === edge.target);
    return source && target
      ? (source.position.x + this.getNodeWidth(source) + target.position.x) / 2
      : 0;
  }

  edgeLabelY(edge: WorkflowEdge): number {
    const source = this.nodes.find(node => node.id === edge.source);
    const target = this.nodes.find(node => node.id === edge.target);
    return source && target
      ? (source.position.y + this.getNodeHeight(source) / 2 + target.position.y + this.getNodeHeight(target) / 2) / 2 - 8
      : 0;
  }

  private getOutcome(workflow: WorkflowDiagramInstance, tasks: WorkflowTask[]): WorkflowOutcome | null {
    const statusOutcome = this.outcomeFromText(workflow.status);
    if (statusOutcome) return statusOutcome;

    const currentNodeOutcome = this.outcomeFromText(workflow.currentNode ?? '');
    const terminalStatus = /complete|finished|terminated|closed/i.test(workflow.status ?? '');
    if (currentNodeOutcome) return currentNodeOutcome;
    if (!terminalStatus) return null;

    const latestDecision = [...tasks]
      .sort((a, b) => Number(b.sequenceNo) - Number(a.sequenceNo))
      .map(task => this.outcomeFromText(task.decision ?? task.status ?? ''))
      .find((decision): decision is WorkflowOutcome => decision !== null);
    return latestDecision ?? null;
  }

  private getSerialReceivedAt(task: WorkflowTask, index: number, tasks: WorkflowTask[]): string | null {
    const createdAt = task.createdAt || null;
    if (index === 0) return createdAt;

    const previousCompletedAt = tasks[index - 1]?.completedAt;
    if (!previousCompletedAt) return createdAt;

    const createdTime = this.parseWorkflowTimestamp(createdAt);
    const previousCompletedTime = this.parseWorkflowTimestamp(previousCompletedAt);
    if (createdTime === null || previousCompletedTime === null || previousCompletedTime > createdTime) {
      return previousCompletedAt;
    }

    return createdAt;
  }

  private parseWorkflowTimestamp(value: string | null): number | null {
    if (!value) return null;
    const compact = value.trim().match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/);
    const date = compact
      ? new Date(Date.UTC(
          Number(compact[1]), Number(compact[2]) - 1, Number(compact[3]),
          Number(compact[4]), Number(compact[5]), Number(compact[6])
        ))
      : new Date(value);
    const timestamp = date.getTime();
    return Number.isNaN(timestamp) ? null : timestamp;
  }

  private outcomeFromText(value: string): WorkflowOutcome | null {
    const normalized = String(value ?? '')
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .toLowerCase();
    if (/(^|[^a-z])(reject(?:ed)?|declin(?:e|ed)|deny|denied)([^a-z]|$)/.test(normalized)) {
      return 'REJECTED';
    }
    if (/(^|[^a-z])(approve(?:d)?|accept(?:ed)?)([^a-z]|$)/.test(normalized)) {
      return 'APPROVED';
    }
    return null;
  }
}
