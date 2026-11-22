/**
 * `@kube-ai-hub/ui` — the presentation layer.
 *
 * Permanent contract, inherited from bisheng's shared UI package because the
 * reasons hold here too:
 *
 * 1. No state management. Props and callbacks only.
 * 2. No requests. Data comes in, events go out.
 * 3. No i18n. Every string is passed as a prop; the app owns translation.
 * 4. No routing. Navigation is a callback.
 *
 * A component that needs any of these belongs in the app, not here.
 * `config/package-boundaries.test.ts` enforces the rules by scanning source.
 *
 * Components wrap ai-kit rather than reimplementing it: ai-kit owns appearance
 * and accessibility, this package owns the agent-facing contract.
 */

export { AiButton, AiSurface } from './ai-controls';
export type { AiButtonProps, AiSurfaceProps } from './ai-controls';

// Re-exported so feature code imports from one place and cannot accidentally
// pull an unstyled primitive that bypasses the ai-kit tokens.
export {
  Badge,
  Button,
  Card,
  DescriptionItem,
  DescriptionList,
  Panel,
  ResourceForm,
  Switch,
  /*
   * `Checkbox` is re-exported for the same reason as `Switch`: a page that needs one
   * on/off control (the edge-node join form's "add the default taint") must not hand-roll
   * a styled box, and a bare `<input type=checkbox>` bypasses the focus ring and the
   * checked-state tokens every other control draws from ai-kit.
   */
  Checkbox,
  Radio,
  RadioGroup,
  type FormSchema,
  Drawer,
  Dropdown,
  Empty,
  FormField,
  Icon,
  Input,
  InputSearch,
  InputPassword,
  Label,
  Alert,
  Notify,
  Menu,
  Collapse,
  Pagination,
  PasswordStrengthMeter,
  ResourceList,
  Select,
  MultiSelect,
  AutoComplete,
  StatisticsGroup,
  MetricCard,
  MetricCell,
  MetricRing,
  TrendChart,
  TREND_SERIES_COLORS,
  Progress,
  Skeleton,
  /*
   * The refresh veil and the chart skeleton.
   *
   * Shared so every in-place refresh looks the same — the resource tables and the
   * chart panels both draw `RefreshVeil`, and a chart's first load uses the same
   * pulse bars as a table's skeleton rows.
   */
  RefreshVeil,
  ChartSkeleton,
  Table,
  Tabs,
  TabsContent,
  Textarea,
  AccentToggle,
  ThemeProvider,
  ThemeToggle,
  useTheme,
  themeBootstrapScript,
  Tooltip,
  /*
   * `Popover` is the click-to-open sibling of `Tooltip`, and it is re-exported for the
   * same reason: a page that needs a scrollable panel of its own (the node list's
   * overflow labels) should not hand-roll Radix, and `Tooltip trigger="click"` caps at
   * `max-w-xs` with tooltip padding — fine for a sentence, wrong for a list.
   */
  Popover,
  Tag,
  Modal,
  /*
   * `YamlEditor` is deliberately not re-exported.
   *
   * This barrel is what every page imports, so re-exporting the editor tied
   * CodeMirror (188 KB gzip) to every first load. Consumers import it from
   * `@kube-ai-hub/ai-kit` inside the dialog chunk that actually renders it.
   */
  cn,
  /** Lets a console page teach the schema layer a field type it does not ship. */
  registerFieldType,
  /**
   * Scroll and focus the first field that failed validation.
   *
   * `ResourceForm` uses it internally; exporting it lets a hand-written dialog get the
   * same behaviour instead of a second copy (which is what 添加集群 had before).
   */
  focusFirstInvalidField,
  hasFocusWithin,
  useIsMobile,
  useMediaQuery,
  useSpotlight,
} from '@kube-ai-hub/ai-kit';

export type {
  AccentPalette,
  ButtonProps,
  CardProps,
  RefreshVeilProps,
  ChartSkeletonProps,
  DescriptionItemProps,
  DescriptionListProps,
  PanelProps,
  DropdownItem,
  FieldRenderer,
  FieldRendererContext,
  DropdownProps,
  IconName,
  ListAction,
  ListColumn,
  ListFilter,
  ListSchema,
  MenuNode,
  MenuProps,
  CollapseProps,
  PasswordStrengthCheck,
  PasswordStrengthLevel,
  PasswordStrengthMeterProps,
  ResourceListProps,
  SelectOption,
  SelectProps,
  AutoCompleteProps,
  StatisticItem,
  StatisticsGroupProps,
  MetricCardProps,
  MetricTone,
  MetricState,
  MetricVariant,
  MetricHover,
  MetricCellProps,
  MetricRingProps,
  TrendChartProps,
  TrendPoint,
  TrendSeries,
  SortOrder,
  TabItem,
  TableColumn,
  NotifyOptions,
  NotifyTone,
  NotifyPlacement,
} from '@kube-ai-hub/ai-kit';
