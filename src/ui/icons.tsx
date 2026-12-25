const Icon = ({ d }: { d: string }) => <svg className="icon" viewBox="0 0 20 20" aria-hidden><path d={d} /></svg>

export const CheckIcon = () => <Icon d="m4 10.8 4 4L16.2 5.5" />
export const TrashIcon = () => <Icon d="M3.8 5.7h12.4M8 5.5V3.6h4v1.9M5.3 5.7l.8 10.7h7.8l.8-10.7M8.4 8.6v5M11.6 8.6v5" />
export const FloatIcon = () => <Icon d="M8 4H4v12h12v-4M11 3.8h5.2V9M16 4l-6.5 6.5" />
export const DockIcon = () => <Icon d="M3.5 4h13v12h-13zM12 4v12M5.5 10h4M7.8 8l2 2-2 2" />
export const LinkIcon = () => <Icon d="M8.4 11.6a3.2 3.2 0 0 0 4.5 0l3-3a3.2 3.2 0 0 0-4.5-4.5L10 5.5M11.6 8.4a3.2 3.2 0 0 0-4.5 0l-3 3a3.2 3.2 0 0 0 4.5 4.5L10 14.5" />
export const CropIcon = () => <Icon d="M6 2.5V14h11.5M2.5 6H14v11.5" />
