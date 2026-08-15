/* Every icon the page uses, named once.
 *
 * One module so a glyph means the same thing everywhere: the prism is the app,
 * the comb is a mixture, the stack is a replication, the cluster is a group of
 * random effects. Panels, the header, the empty states and the act titles all
 * pull from here, which is what makes an empty panel legible — it is wearing
 * the same face as the thing that will fill it.
 *
 * Imported one file at a time rather than from the barrel: the free set is
 * 5 437 icons and the barrel drags all of them through dev's module graph.
 */

import type { IconSvgElement } from '@hugeicons/svelte';

import Prism01Icon from '@hugeicons/core-free-icons/Prism01Icon';
import RippleIcon from '@hugeicons/core-free-icons/RippleIcon';
import DivideSignCircleIcon from '@hugeicons/core-free-icons/DivideSignCircleIcon';
import Analytics03Icon from '@hugeicons/core-free-icons/Analytics03Icon';
import Layers01Icon from '@hugeicons/core-free-icons/Layers01Icon';
import MoleculesIcon from '@hugeicons/core-free-icons/MoleculesIcon';
import SpiralsIcon from '@hugeicons/core-free-icons/SpiralsIcon';
import FunctionOfXIcon from '@hugeicons/core-free-icons/FunctionOfXIcon';
import RulerIcon from '@hugeicons/core-free-icons/RulerIcon';
import Target01Icon from '@hugeicons/core-free-icons/Target01Icon';
import Target03Icon from '@hugeicons/core-free-icons/Target03Icon';
import AudioWaveformIcon from '@hugeicons/core-free-icons/AudioWaveformIcon';
import HashIcon from '@hugeicons/core-free-icons/HashIcon';
import SignalMedium01Icon from '@hugeicons/core-free-icons/SignalMedium01Icon';
import DicesIcon from '@hugeicons/core-free-icons/DicesIcon';
import Refresh01Icon from '@hugeicons/core-free-icons/Refresh01Icon';
import PlayIcon from '@hugeicons/core-free-icons/PlayIcon';
import Table01Icon from '@hugeicons/core-free-icons/Table01Icon';
import GaugeIcon from '@hugeicons/core-free-icons/GaugeIcon';
import DocumentValidationIcon from '@hugeicons/core-free-icons/DocumentValidationIcon';
import BookOpen01Icon from '@hugeicons/core-free-icons/BookOpen01Icon';
import CpuIcon from '@hugeicons/core-free-icons/CpuIcon';
import ArrowDown01Icon from '@hugeicons/core-free-icons/ArrowDown01Icon';
import Cancel01Icon from '@hugeicons/core-free-icons/Cancel01Icon';
import TeachingIcon from '@hugeicons/core-free-icons/TeachingIcon';
import ViewIcon from '@hugeicons/core-free-icons/ViewIcon';
import DivideSignIcon from '@hugeicons/core-free-icons/DivideSignIcon';
import ChartAverageIcon from '@hugeicons/core-free-icons/ChartAverageIcon';
import ReloadIcon from '@hugeicons/core-free-icons/ReloadIcon';
import BlurIcon from '@hugeicons/core-free-icons/BlurIcon';
import Grid3X3Icon from '@hugeicons/core-free-icons/Grid3X3Icon';
import BendToolIcon from '@hugeicons/core-free-icons/BendToolIcon';
import FunctionSquareIcon from '@hugeicons/core-free-icons/FunctionSquareIcon';
import ChartDecreaseIcon from '@hugeicons/core-free-icons/ChartDecreaseIcon';
import ScissorIcon from '@hugeicons/core-free-icons/ScissorIcon';
import BoxesIcon from '@hugeicons/core-free-icons/BoxesIcon';
import Image02Icon from '@hugeicons/core-free-icons/Image02Icon';

export type Icon = IconSvgElement;

export const ICON = {
	/** The app. White light in, its components out — that is the whole method. */
	mark: Prism01Icon,

	/** The five acts, in order. */
	smear: RippleIcon,
	divide: DivideSignCircleIcon,
	mixture: Analytics03Icon,
	replicate: Layers01Icon,
	groups: MoleculesIcon,
	picture: Image02Icon,

	/** Panel subjects. */
	transform: SpiralsIcon,
	model: FunctionOfXIcon,
	measure: RulerIcon,
	select: Target03Icon,
	paper: DocumentValidationIcon,
	table: Table01Icon,
	gauge: GaugeIcon,
	notes: BookOpen01Icon,
	device: CpuIcon,

	/** Controls. */
	target: Target01Icon,
	wave: AudioWaveformIcon,
	count: HashIcon,
	noise: SignalMedium01Icon,
	reseed: DicesIcon,
	redraw: Refresh01Icon,
	run: PlayIcon,
	stop: Cancel01Icon,
	chevron: ArrowDown01Icon,
	guide: TeachingIcon,
	reset: ReloadIcon,

	/** The seven choices this reimplementation had to make on its own. */
	choiceBandwidth: BlurIcon,
	choiceGrid: Grid3X3Icon,
	choiceElbow: BendToolIcon,
	choiceKernel: FunctionSquareIcon,
	choiceTruncation: ScissorIcon,
	choiceBatching: BoxesIcon,
	choiceSolver: ChartDecreaseIcon,

	/** The three faces of the transform in Act I. */
	observe: ViewIcon,
	divideOp: DivideSignIcon,
	fit: ChartAverageIcon
} as const satisfies Record<string, Icon>;
