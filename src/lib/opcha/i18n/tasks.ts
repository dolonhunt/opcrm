// OP CHA — tasks/daily-flow module i18n dictionary (en / bn / zh).
// Enumeration labels (statuses, priorities, fail reasons, categories, sources)
// live in core.ts; everything screen-specific for the Today / My Tasks /
// Assign Task / Team Progress screens lives here.
import type { Lang } from "./core";

const en: Record<string, string> = {
  /* shared task form fields */
  "task.fieldTitle": "Task title",
  "task.fieldPriority": "Priority",
  "task.fieldCategory": "Category",
  "task.fieldDesc": "Description",
  "task.fieldDue": "Due date",
  "task.fieldAssignee": "Assign to",
  "task.progress": "Progress",
  "task.progressVal": "Progress · {n}%",
  "task.failReason": "Failure reason",
  "task.pickReason": "Select reason",
  "task.failNote": "Failure note",
  "task.charsLeft": "{n} characters left",
  "task.remove": "Remove",
  "task.retry": "Try again",
  "task.count": "{n} tasks",
  "task.assignedBy": "By {name}",
  "task.titlePh": "e.g. Prepare renewal documents",
  "task.descPh": "Details (optional)",
  "task.failNotePh": "What blocked this task?",

  /* today screen */
  "today.heading": "Today · {date}",
  "today.morning": "Morning plan",
  "today.evening": "Evening update",
  "today.late": "Late",
  "today.missing": "Not submitted",
  "today.assignedToday": "Assigned to you",
  "today.planForToday": "Today's plan",
  "today.prefilledHint": "Prefilled from yesterday's plan",
  "today.titlePh": "What will you do today?",
  "today.addTask": "Add task",
  "today.submitMorning": "Submit morning plan",
  "today.morningOk": "Morning plan submitted",
  "today.errTitle": "Enter a title for every task",
  "today.markAll": "Choose a status for every task",
  "today.tasksToday": "Today's tasks",
  "today.addExtra": "Add extra task",
  "today.extras": "Extra tasks",
  "today.nextDay": "Next day plan",
  "today.addNextDay": "Add plan item",
  "today.summary": "Day summary",
  "today.summaryPh": "How did the day go?",
  "today.submitEvening": "Submit evening update",
  "today.eveningOk": "Evening update submitted",
  "today.dayDone": "Day complete",
  "today.results": "Results",
  "today.noTasks": "No tasks today",
  "today.noTasksHint": "Tasks you plan will appear here",

  /* my tasks screen */
  "mytasks.empty": "No tasks on this day",
  "mytasks.hint": "Pick a date to see its tasks",

  /* assign task screen */
  "assign.form": "New assignment",
  "assign.submit": "Assign task",
  "assign.ok": "Task assigned",
  "assign.recent": "Assigned today",
  "assign.recentEmpty": "No tasks assigned for today",
  "assign.errUser": "Select a member",
  "assign.errTitle": "Enter a title",

  /* team progress screen */
  "team.title": "Team progress",
  "team.morning": "Morning",
  "team.evening": "Evening",
  "team.completion": "Completion",
  "team.empty": "No activity on this day",
  "team.assignTo": "Assign task to {name}",

  /* api error codes produced by this module */
  "err.fail_reason_required": "Failure reason and note are required",
  "err.task_mismatch": "Task is not yours for today",
  "err.not_found": "Not found",
};

const bn: Record<string, string> = {
  /* shared task form fields */
  "task.fieldTitle": "কাজের শিরোনাম",
  "task.fieldPriority": "অগ্রাধিকার",
  "task.fieldCategory": "ক্যাটাগরি",
  "task.fieldDesc": "বিবরণ",
  "task.fieldDue": "ডেডলাইন",
  "task.fieldAssignee": "কাকে দেওয়া হবে",
  "task.progress": "অগ্রগতি",
  "task.progressVal": "অগ্রগতি · {n}%",
  "task.failReason": "ব্যর্থতার কারণ",
  "task.pickReason": "কারণ নির্বাচন করুন",
  "task.failNote": "ব্যর্থতার বিবরণ",
  "task.charsLeft": "{n} অক্ষর বাকি",
  "task.remove": "সরান",
  "task.retry": "আবার চেষ্টা করুন",
  "task.count": "{n}টি কাজ",
  "task.assignedBy": "দিয়েছেন {name}",
  "task.titlePh": "যেমন: নবায়ন ডকুমেন্ট প্রস্তুত",
  "task.descPh": "বিবরণ (ঐচ্ছিক)",
  "task.failNotePh": "কী কারণে কাজটি আটকে গেল?",

  /* today screen */
  "today.heading": "আজ · {date}",
  "today.morning": "সকালের পরিকল্পনা",
  "today.evening": "সন্ধ্যার আপডেট",
  "today.late": "দেরি",
  "today.missing": "জমা হয়নি",
  "today.assignedToday": "আপনাকে দেওয়া কাজ",
  "today.planForToday": "আজকের পরিকল্পনা",
  "today.prefilledHint": "গতকালের পরিকল্পনা থেকে পূরণ করা",
  "today.titlePh": "আজ কী করবেন?",
  "today.addTask": "কাজ যোগ করুন",
  "today.submitMorning": "সকালের পরিকল্পনা জমা দিন",
  "today.morningOk": "সকালের পরিকল্পনা জমা হয়েছে",
  "today.errTitle": "প্রতিটি কাজের শিরোনাম লিখুন",
  "today.markAll": "প্রতিটি কাজের অবস্থা নির্বাচন করুন",
  "today.tasksToday": "আজকের কাজ",
  "today.addExtra": "বাড়তি কাজ যোগ করুন",
  "today.extras": "বাড়তি কাজ",
  "today.nextDay": "আগামীকালের পরিকল্পনা",
  "today.addNextDay": "পরিকল্পনা যোগ করুন",
  "today.summary": "দিনের সারসংক্ষেপ",
  "today.summaryPh": "দিনটি কীভাবে গেল?",
  "today.submitEvening": "সন্ধ্যার আপডেট জমা দিন",
  "today.eveningOk": "সন্ধ্যার আপডেট জমা হয়েছে",
  "today.dayDone": "আজকের দিন সম্পন্ন",
  "today.results": "ফলাফল",
  "today.noTasks": "আজ কোনো কাজ নেই",
  "today.noTasksHint": "পরিকল্পিত কাজগুলো এখানে দেখা যাবে",

  /* my tasks screen */
  "mytasks.empty": "এই দিনে কোনো কাজ নেই",
  "mytasks.hint": "তারিখ বাছলে সেদিনের কাজ দেখা যাবে",

  /* assign task screen */
  "assign.form": "নতুন অ্যাসাইনমেন্ট",
  "assign.submit": "টাস্ক দিন",
  "assign.ok": "টাস্ক দেওয়া হয়েছে",
  "assign.recent": "আজ দেওয়া টাস্ক",
  "assign.recentEmpty": "আজ কোনো টাস্ক দেওয়া হয়নি",
  "assign.errUser": "একজন সদস্য নির্বাচন করুন",
  "assign.errTitle": "শিরোনাম লিখুন",

  /* team progress screen */
  "team.title": "টিমের অগ্রগতি",
  "team.morning": "সকাল",
  "team.evening": "সন্ধ্যা",
  "team.completion": "সম্পূর্ণতা",
  "team.empty": "এই দিনে কোনো তথ্য নেই",
  "team.assignTo": "{name}-কে টাস্ক দিন",

  /* api error codes produced by this module */
  "err.fail_reason_required": "আংশিক/হয়নি কাজের কারণ ও বিবরণ আবশ্যক",
  "err.task_mismatch": "কাজটি আজকের বা আপনার নয়",
  "err.not_found": "পাওয়া যায়নি",
};

const zh: Record<string, string> = {
  /* shared task form fields */
  "task.fieldTitle": "任务标题",
  "task.fieldPriority": "优先级",
  "task.fieldCategory": "类别",
  "task.fieldDesc": "描述",
  "task.fieldDue": "截止日期",
  "task.fieldAssignee": "分配给",
  "task.progress": "进度",
  "task.progressVal": "进度 · {n}%",
  "task.failReason": "失败原因",
  "task.pickReason": "选择原因",
  "task.failNote": "失败说明",
  "task.charsLeft": "还可输入 {n} 字",
  "task.remove": "移除",
  "task.retry": "重试",
  "task.count": "{n} 个任务",
  "task.assignedBy": "由 {name} 分配",
  "task.titlePh": "例如：准备续约文件",
  "task.descPh": "详情（选填）",
  "task.failNotePh": "是什么阻碍了这个任务？",

  /* today screen */
  "today.heading": "今日 · {date}",
  "today.morning": "晨间计划",
  "today.evening": "晚间汇报",
  "today.late": "迟交",
  "today.missing": "未提交",
  "today.assignedToday": "分配给你的任务",
  "today.planForToday": "今日计划",
  "today.prefilledHint": "已按昨日计划预填",
  "today.titlePh": "今天要做什么？",
  "today.addTask": "添加任务",
  "today.submitMorning": "提交晨间计划",
  "today.morningOk": "晨间计划已提交",
  "today.errTitle": "请填写每个任务的标题",
  "today.markAll": "请为每个任务选择状态",
  "today.tasksToday": "今日任务",
  "today.addExtra": "添加临时任务",
  "today.extras": "临时任务",
  "today.nextDay": "明日计划",
  "today.addNextDay": "添加计划事项",
  "today.summary": "当日总结",
  "today.summaryPh": "今天过得如何？",
  "today.submitEvening": "提交晚间汇报",
  "today.eveningOk": "晚间汇报已提交",
  "today.dayDone": "今日流程已完成",
  "today.results": "完成情况",
  "today.noTasks": "今日暂无任务",
  "today.noTasksHint": "计划的任务将显示在这里",

  /* my tasks screen */
  "mytasks.empty": "当天没有任务",
  "mytasks.hint": "选择日期查看当天任务",

  /* assign task screen */
  "assign.form": "新建分配",
  "assign.submit": "分配任务",
  "assign.ok": "任务已分配",
  "assign.recent": "今日已分配",
  "assign.recentEmpty": "今日没有分配任务",
  "assign.errUser": "请选择成员",
  "assign.errTitle": "请输入标题",

  /* team progress screen */
  "team.title": "团队进度",
  "team.morning": "晨间",
  "team.evening": "晚间",
  "team.completion": "完成度",
  "team.empty": "当天暂无数据",
  "team.assignTo": "分配任务给 {name}",

  /* api error codes produced by this module */
  "err.fail_reason_required": "部分完成或未完成必须填写失败原因与说明",
  "err.task_mismatch": "该任务不属于你的今日任务",
  "err.not_found": "未找到",
};

export const tasksI18n: Record<Lang, Record<string, string>> = { en, bn, zh };
