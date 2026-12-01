import type { Review } from '../types'

export type Lists = { mine: Review[]; waiting: Review[] }

export const GITHUB_QUERY = `
fragment pr on PullRequest {
  number title url updatedAt isDraft reviewDecision
  repository { nameWithOwner }
  latestReviews(first: 10) { nodes { state author { login } } }
}
query {
  mine: search(query: "is:pr is:open archived:false author:@me", type: ISSUE, first: 30) { nodes { ...pr } }
  waiting: search(query: "is:pr is:open archived:false review-requested:@me", type: ISSUE, first: 30) { nodes { ...pr } }
}`

type GithubPr = {
  number: number
  title: string
  url: string
  updatedAt: string
  isDraft: boolean
  reviewDecision: string | null
  repository: { nameWithOwner: string }
  latestReviews: { nodes: { state: string; author: { login: string } | null }[] }
}

export function ago(iso: string, now: number): string {
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60000))
  if (minutes < 60) return `${minutes}m`
  const hours = Math.round(minutes / 60)
  if (hours < 48) return `${hours}h`
  return `${Math.round(hours / 24)}d`
}

function fromGithub(pr: GithubPr, now: number): Review {
  return {
    id: `#${pr.number}`,
    title: pr.title,
    repo: pr.repository.nameWithOwner,
    url: pr.url,
    status: pr.isDraft
      ? 'DRAFT'
      : (pr.reviewDecision ?? 'OPEN').replace('REVIEW_REQUIRED', 'OPEN'),
    approvedBy: pr.latestReviews.nodes
      .filter(review => review.state === 'APPROVED' && review.author)
      .map(review => review.author!.login),
    updated: ago(pr.updatedAt, now),
  }
}

export function parseGithub(stdout: string, now: number): Lists {
  const { data } = JSON.parse(stdout) as {
    data: { mine: { nodes: GithubPr[] }; waiting: { nodes: GithubPr[] } }
  }
  const list = (nodes: GithubPr[]) =>
    nodes.filter(node => node && node.url).map(node => fromGithub(node, now))

  return { mine: list(data.mine.nodes), waiting: list(data.waiting.nodes) }
}

// The CRUX dashboards come back as a markdown table whose cells are reference
// links (`[CR-123][1]`) with markdown-escaped text.
function linkText(cell: string): string {
  const match = cell.trim().match(/^\[(.*)\]\[\d+\]$/)

  return (match?.[1] ?? cell).replace(/\\(.)/g, '$1').trim()
}

function fromCruxRow(row: Record<string, string>): Review {
  const id = linkText(row['ID'] ?? '')
  const summary = linkText(row['Summary'] ?? '')
  const scope = summary.match(/^\[([^\]]+)\]\s*(.*)$/)

  return {
    id,
    title: scope?.[2] ?? summary,
    repo: scope?.[1] ?? '',
    url: `https://code.amazon.com/reviews/${id}`,
    status: (row['Status'] ?? '').trim(),
    approvedBy: (row['Approved by'] ?? '')
      .split(/[\s,]+/)
      .filter(word => /^[a-z0-9-]+$/i.test(word)),
    updated: (row['Last touched'] ?? '').match(/^(.*?ago)/)?.[1] ?? '',
  }
}

export function parseCruxTable(markdown: string): Review[] {
  const lines = markdown.split('\n').filter(line => line.startsWith('|'))
  if (lines.length < 2) return []
  const cells = (line: string) => line.slice(1, -1).split(/(?<!\\)\|/)
  const header = cells(lines[0] ?? '').map(cell => cell.trim())

  return lines
    .slice(2)
    .map(line => Object.fromEntries(cells(line).map((cell, i) => [header[i], cell])))
    .map(fromCruxRow)
    .filter(review => review.id.startsWith('CR-'))
}

// builder-mcp answers each input as its own JSON object, sometimes several in
// one text block, each holding the page's markdown under `content.content`, or
// `content.error` when the page could not be read.
export function cruxPages(text: string): string[] {
  const pages: string[] = []
  for (const chunk of text.split(/(?<=\})(?=\{"content")/)) {
    let parsed: { content?: { content?: string; error?: string } } | undefined
    try {
      parsed = JSON.parse(chunk)
    } catch {
      pages.push(chunk)
      continue
    }
    if (parsed?.content?.error) throw new Error(parsed.content.error)
    pages.push(parsed?.content?.content ?? chunk)
  }

  return pages
}

// CodeReviewReadActions' get-approval-status reads the latest revision unless
// told otherwise, so an approval listed there still stands.
export function approvedLatest(text: string, user: string): boolean {
  const parsed = JSON.parse(text) as {
    content?: { data?: { allApprovals?: { id: string; type: string }[] } }
  }

  return (parsed.content?.data?.allApprovals ?? []).some(
    approval => approval.type === 'USER' && approval.id === user,
  )
}

// get-cr-info's status is the latest revision's, so `merged` is what says the
// CR landed. A status it can't read leaves the CR listed.
export function isClosed(text: string): boolean {
  const parsed = JSON.parse(text) as { content?: { data?: { status?: string; merged?: boolean } } }
  const data = parsed.content?.data

  return data?.merged === true || /SHIPPED|MERGED|CANCEL|CLOSED|DISCARD|ABANDON/i.test(data?.status ?? '')
}
