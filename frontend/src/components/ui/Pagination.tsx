interface PaginationProps {
  page: number;
  totalPages: number;
  onPage: (page: number) => void;
}

/** Previous and next, with "Page 2 of 5" between them. Skeleton: renders nothing. */
export function Pagination(props: PaginationProps) {
  void props;
  return null;
}
