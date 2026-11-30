import { useEffect, useRef, useState, type ReactNode } from "react";
import { Linking } from "react-native";
import { EnrichedMarkdownText } from "react-native-enriched-markdown";
import { View } from "react-native";
import { Image as ComposeImage, Button, Column, DropdownMenu, DropdownMenuItem, Host, HorizontalDivider, RNHostView, LinearProgressIndicator, OutlinedTextField, Row, SegmentedButton, Spacer, SingleChoiceSegmentedButtonRow, Text, useMaterialColors, useNativeState } from "@expo/ui/jetpack-compose";
import { fillMaxWidth, height, padding, verticalScroll, weight, width } from "@expo/ui/jetpack-compose/modifiers";
import type { StoreApp } from "../sources/Source";
import { PermissionList } from "../components/PermissionList";
import { Show } from "../components/Show";
import { RatingStars, StarRow } from "./RatingStars";
import { appRatingKey, fetchReviews, type OwnedReview } from "../sources/ratings";
import type { Review } from "../sources/Source";
import { canSubmitReview, reviewErrorMessage } from "./reviewFormState";

type Tab = "details" | "permissions" | "reviews";

function sizeLabel(value?: number): string {
  if (!value || value < 0) return "Not available";
  if (value >= 1024 ** 3) return `${(value / 1024 ** 3).toFixed(1)} GB`;
  if (value >= 1024 ** 2) return `${(value / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.ceil(value / 1024)} KB`;
}

function screenshotItem(app: StoreApp, src: string, index: number) {
  return <ComposeImage key={`${app.id}-${index}`} source={{ uri: src }} contentDescription={`${app.name} screenshot`} modifiers={[width(620), height(349)]} />;
}

function repositoryOptionLabel(option: NonNullable<StoreApp["repoOptions"]>[number], selectedRepo: string | undefined): string {
  let label = `${option.name}${option.version ? ` · ${option.version}` : ""}`;
  if (option.repoId === selectedRepo) label += " ✓";
  if (!option.installable && option.note) label += ` — ${option.note}`;
  return label;
}

function RemoveButton({ installed, busy, onRemove }: { installed: boolean; busy: boolean; onRemove: () => void }) {
  if (!installed) return null;
  return <Button enabled={!busy} onClick={onRemove}><Text>Remove</Text></Button>;
}

// Install itself is the app bar's button; this only picks where it installs from.
function SourcePicker({ options, selectedRepository, expanded, setExpanded, onChoose }: {
  options: NonNullable<StoreApp["repoOptions"]>; selectedRepository: NonNullable<StoreApp["repoOptions"]>[number] | undefined;
  expanded: boolean; setExpanded: (value: boolean) => void; onChoose: (repoId: string) => void;
}) {
  if (!selectedRepository) return null;
  const label = `Source: ${selectedRepository.name}`;
  if (options.length <= 1) return <Text style={{ typography: "labelLarge" }}>{label}</Text>;
  const items = options.map((option) => <DropdownMenuItem key={option.repoId} onClick={() => { setExpanded(false); onChoose(option.repoId); }}>
    <DropdownMenuItem.Text>{repositoryOptionLabel(option, selectedRepository.repoId)}</DropdownMenuItem.Text>
  </DropdownMenuItem>);
  return <DropdownMenu expanded={expanded} onDismissRequest={() => setExpanded(false)}>
    <DropdownMenu.Trigger><Button onClick={() => setExpanded(true)}><Text>{`${label}  ▾`}</Text></Button></DropdownMenu.Trigger>
    <DropdownMenu.Items>{items}</DropdownMenu.Items>
  </DropdownMenu>;
}

function selectedRepositoryNote(note: string | undefined) {
  if (!note) return null;
  return <Text style={{ typography: "bodySmall" }}>{note}</Text>;
}

function progressPanel(progress: string, busy: boolean, canCancel: boolean, onCancel: () => void) {
  if (!progress) return null;
  return <Column verticalArrangement={{ spacedBy: 6 }}>
    <Text style={{ typography: "bodySmall" }}>{progress}</Text>
    <Show when={busy && canCancel}><Button onClick={onCancel}><Text>Cancel</Text></Button></Show>
  </Column>;
}

// The line under the app bar doubles as the progress bar while an operation runs.
function appBarEdge(progress: string, percent: number | null) {
  if (!progress) return <HorizontalDivider />;
  const ratio = percent === null ? null : Math.min(1, Math.max(0, percent / 100));
  return <LinearProgressIndicator progress={ratio} modifiers={[fillMaxWidth()]} />;
}

function TabBar({ tab, setTab }: { tab: Tab; setTab: (tab: Tab) => void }) {
  const tabs: { id: Tab; label: string }[] = [
    { id: "details", label: "Details" }, { id: "permissions", label: "Permissions" }, { id: "reviews", label: "Reviews" },
  ];
  const items = tabs.map((item) => <SegmentedButton key={item.id} selected={tab === item.id} onClick={() => setTab(item.id)}>
    <SegmentedButton.Label><Text>{item.label}</Text></SegmentedButton.Label>
  </SegmentedButton>);
  return <SingleChoiceSegmentedButtonRow>{items}</SingleChoiceSegmentedButtonRow>;
}

function safetySection(app: StoreApp) {
  const safetyItems = app.safety?.items ?? [];
  const antiFeatures = app.antiFeatures ?? [];
  const categories = app.ageRating?.categories ?? [];
  const safetyRows = safetyItems.map((item) => <Column key={item.id} verticalArrangement={{ spacedBy: 2 }} modifiers={[padding(6, 0, 6, 0)]}>
    <Text style={{ typography: "titleSmall" }}>{item.title}</Text><Text style={{ typography: "bodySmall" }}>{item.description}</Text>
  </Column>);
  const antiFeatureRows = antiFeatures.map((item) => <Column key={item.id} verticalArrangement={{ spacedBy: 2 }} modifiers={[padding(6, 0, 6, 0)]}>
    <Text style={{ typography: "titleSmall" }}>{item.title}</Text><Text style={{ typography: "bodySmall" }}>{item.description}</Text>
    <Text style={{ typography: "bodySmall" }}>{item.reason}</Text>
  </Column>);
  const categoryRows = categories.map((item) => <Text key={item.id} style={{ typography: "bodySmall" }}>{`${item.title}: ${item.level}`}</Text>);
  if (!app.safety && antiFeatures.length === 0 && !app.ageRating) return null;
  const level = app.safety?.level.replaceAll("-", " ");
  return <Column verticalArrangement={{ spacedBy: 6 }}>
    <Text style={{ typography: "titleMedium" }}>Safety</Text>
    {level ? <Text style={{ typography: "bodyMedium" }}>{`Safety assessment: ${level}`}</Text> : null}
    {safetyRows}{antiFeatureRows}
    {app.ageRating ? <Text style={{ typography: "bodyMedium" }}>{`Age rating: ${app.ageRating.label || `${app.ageRating.minimumAge}+`} ${app.ageRating.system}`}</Text> : null}
    {categoryRows}
  </Column>;
}

// React Native views (Markdown, screenshot list) sit in RNHostView; a Host never nests in a Host.
function tabDetails(app: StoreApp, markdown: string, colors: ReturnType<typeof useMaterialColors>, openLink: (event: { url: string }) => void, contentWidth: number) {
  return <Column verticalArrangement={{ spacedBy: 14 }}>
    <RNHostView matchContents><View style={{ width: contentWidth }}><EnrichedMarkdownText markdown={markdown} flavor="commonmark" selectable onLinkPress={openLink}
    markdownStyle={{ paragraph: { fontSize: 14, color: colors.onSurface, lineHeight: 21, marginBottom: 12 },
      h1: { color: colors.onSurface }, h2: { color: colors.onSurface }, h3: { color: colors.onSurface },
      list: { color: colors.onSurface, itemSpacing: 5 }, link: { color: colors.primary } }} /></View></RNHostView>
      <ScreenshotStrip app={app} contentWidth={contentWidth} />
      <DetailFacts app={app} />
      {safetySection(app)}
      <Text style={{ typography: "bodySmall" }}>{`Package name: ${app.packageName}`}</Text>
  </Column>;
}

// Pointer users have no horizontal swipe, so the strip pages with buttons instead of scrolling.
function ScreenshotStrip({ app, contentWidth }: { app: StoreApp; contentWidth: number }) {
  const [start, setStart] = useState(0);
  if (app.screenshots.length === 0) return null;
  const perPage = Math.max(1, Math.floor((contentWidth - 120) / 628));
  const first = Math.min(start, Math.max(0, app.screenshots.length - perPage));
  const visible = app.screenshots.slice(first, first + perPage).map((src, offset) => screenshotItem(app, src, first + offset));
  const hasMore = app.screenshots.length > perPage;
  const counter = `${first + 1}–${Math.min(first + perPage, app.screenshots.length)} of ${app.screenshots.length}`;
  return <Column verticalArrangement={{ spacedBy: 8 }}>
    <Row verticalAlignment="center" horizontalArrangement={{ spacedBy: 8 }} modifiers={[fillMaxWidth()]}>
      <Text style={{ typography: "titleMedium" }} modifiers={[weight(1)]}>Screenshots</Text>
      <Show when={hasMore}><Text style={{ typography: "bodySmall" }}>{counter}</Text></Show>
    </Row>
    <Row verticalAlignment="center" horizontalArrangement={{ spacedBy: 8 }}>
      <Show when={hasMore}><Button enabled={first > 0} onClick={() => setStart(Math.max(0, first - perPage))}><Text>‹</Text></Button></Show>
      {visible}
      <Show when={hasMore}><Button enabled={first + perPage < app.screenshots.length} onClick={() => setStart(first + perPage)}><Text>›</Text></Button></Show>
    </Row>
  </Column>;
}

function ReviewCard({ review }: { review: Review }) {
  return <Column verticalArrangement={{spacedBy:4}} modifiers={[padding(12,8,12,8)]}>
    <Text style={{typography:"titleSmall"}}>{`${"★".repeat(review.rating)}${"☆".repeat(5-review.rating)}  ${review.author}`}</Text>
    <Show when={Boolean(review.summary)}><Text style={{typography:"titleMedium"}}>{review.summary}</Text></Show>
    <Text style={{typography:"bodyMedium"}}>{review.description}</Text>
    <Text style={{typography:"bodySmall"}}>{review.date.toLocaleDateString()}</Text>
  </Column>;
}

function ErrorNote({ message }: { message: string }) {
  if (!message) return null;
  return <Text style={{typography:"bodySmall"}} color="#b3261e">{message}</Text>;
}

function DetailFacts({ app }: { app: StoreApp }) {
  const refParts = app.ref.split("/");
  const branch = refParts.length > 3 ? refParts[3] : undefined;
  const rows = [
    ["App ID", app.id], ["Version", app.versionName], ["Download size", sizeLabel(app.downloadSize)],
    ["Installed size", sizeLabel(app.installedSize)], ["Branch", branch], ["Remote / repository", app.origin ?? app.repository],
    ["License", app.license], ["Homepage", app.homepage],
  ].filter((row): row is [string, string] => Boolean(row[1]));
  const elements = rows.map(([label, value]) => <Row key={label} verticalAlignment="center" horizontalArrangement={{ spacedBy: 12 }} modifiers={[padding(8, 10, 8, 10)]}>
    <Text style={{ typography: "labelLarge" }} modifiers={[weight(1)]}>{label}</Text>
    <Text style={{ typography: "bodyMedium" }}>{value}</Text>
  </Row>);
  return <Column>{elements}</Column>;
}

export function DetailScreen({ app, loading, installed, busy, progress, percent, canCancel, error, onRate,
  onSignIn, onSubmitReview, onDeleteReview, onBack, onRemove, onCancel, onChooseRepository, appBar }: {
  app: StoreApp; loading: boolean; installed: boolean; busy: boolean;
  progress: string; percent: number | null; canCancel: boolean; error: string; onRate: (stars: number) => Promise<void>;
  onSignIn: () => Promise<OwnedReview | null>;
  onSubmitReview: (stars:number,title:string,body:string) => Promise<void>; onDeleteReview: () => Promise<void>;
  onBack: () => void; onRemove: () => void; onCancel: () => void; onChooseRepository: (repoId: string) => void;
  appBar: ReactNode;
}) {
  const colors = useMaterialColors();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [reviewError, setReviewError] = useState("");
  const [myReview, setMyReview] = useState<OwnedReview | null>(null);
  const [reviewAccountKey, setReviewAccountKey] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewStars, setReviewStars] = useState(5);
  const titleNative = useNativeState("");
  const bodyNative = useNativeState("");
  const offset = useRef(0);
  const loadingReviews = useRef(false);
  const [hasMoreReviews, setHasMoreReviews] = useState(false);
  // Keyed on the rating key, not the app object: the object is rebuilt on re-renders, which
  // would restart the request and drop its result.
  const reviewKey = appRatingKey(app);
  useEffect(() => {
    let active = true; offset.current = 0;
    void fetchReviews(app, 0, 20).then((items) => { if (active) { setReviews(items); offset.current = items.length; setHasMoreReviews(items.length === 20); } })
      .catch((cause) => { if (active) setReviewError(cause instanceof Error ? cause.message : "Reviews could not be loaded."); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewKey]);
  async function loadMoreReviews() {
    if (loadingReviews.current || !hasMoreReviews) return;
    loadingReviews.current = true;
    try { const items = await fetchReviews(app, offset.current, 20); setReviews((current) => [...current, ...items]); offset.current += items.length; setHasMoreReviews(items.length === 20); }
    catch (cause) { setReviewError(cause instanceof Error ? cause.message : "More reviews could not be loaded."); }
    finally { loadingReviews.current = false; }
  }
  async function sendReview() {
    const draft = {stars:reviewStars,title:titleNative.value,body:bodyNative.value};
    if (!canSubmitReview(draft)) { setReviewError("Add a title or review and check the length limits."); return; }
    setReviewBusy(true); setReviewError("");
    try { await onSubmitReview(draft.stars,draft.title,draft.body); setMyReview(draft); const next = await fetchReviews(app, 0, 20); setReviews(next); offset.current = next.length; }
    catch (cause) { const value = cause as Error & { code?:string }; setReviewError(reviewErrorMessage(value.code,value.message)); }
    finally { setReviewBusy(false); }
  }
  async function removeOwnReview() {
    setReviewBusy(true); setReviewError("");
    try { await onDeleteReview(); setMyReview(null); titleNative.set(""); bodyNative.set(""); setReviews(await fetchReviews(app,0,20)); }
    catch (cause) { setReviewError(cause instanceof Error ? cause.message : "Review could not be deleted."); }
    finally { setReviewBusy(false); }
  }
  async function signInForReview() {
    setReviewBusy(true); setReviewError("");
    try { const own = await onSignIn(); setMyReview(own); if (own) { setReviewStars(own.stars); titleNative.set(own.title); bodyNative.set(own.body); } setReviewAccountKey(app.ref); }
    catch (cause) { setReviewError(cause instanceof Error ? cause.message : "Sign-in was not completed."); }
    finally { setReviewBusy(false); }
  }
  const reviewCards = reviews.map((review) => <ReviewCard key={review.id} review={review} />);
  const reviewEditor = reviewAccountKey === app.ref ? <Column verticalArrangement={{spacedBy:8}}>
    <StarRow selected={reviewStars} enabled={!reviewBusy} onPick={setReviewStars} />
    <OutlinedTextField value={titleNative} singleLine onValueChange={(value) => titleNative.set(value)}><OutlinedTextField.Label>Title (optional)</OutlinedTextField.Label></OutlinedTextField>
    <OutlinedTextField value={bodyNative} onValueChange={(value) => bodyNative.set(value)}><OutlinedTextField.Label>Your review</OutlinedTextField.Label></OutlinedTextField>
    <Row horizontalArrangement={{spacedBy:8}}><Button enabled={!reviewBusy} onClick={() => void sendReview()}><Text>{reviewBusy ? "Sending…" : "Send"}</Text></Button><Show when={Boolean(myReview)}><Button enabled={!reviewBusy} onClick={() => void removeOwnReview()}><Text>Delete</Text></Button></Show></Row>
  </Column> : <Button enabled={!reviewBusy} onClick={() => void signInForReview()}><Text>{reviewBusy ? "Opening account…" : "Sign in to write a review"}</Text></Button>;
  const reviewsContent = <Column verticalArrangement={{spacedBy:8}}>
    <Text style={{typography:"titleLarge"}}>Write a review</Text>
    {reviewEditor}
    <ErrorNote message={reviewError} />
    <Text style={{typography:"titleLarge"}}>Reviews</Text>
    <Show when={reviews.length === 0 && !reviewError}><Text>No reviews yet</Text></Show>
    {reviewCards}
    <Show when={hasMoreReviews}><Button onClick={() => void loadMoreReviews()}><Text>Load more</Text></Button></Show>
  </Column>;
  const [tab, setTab] = useState<Tab>("details");
  // RN views hosted in Compose need an explicit width: the page width minus its horizontal padding.
  const [contentWidth, setContentWidth] = useState(0);
  const [sourceMenuOpen, setSourceMenuOpen] = useState(false);
  const repoOptions = app.repoOptions ?? [];
  const selectedRepository = repoOptions.find((option) => option.repoId === app.repo) ?? repoOptions.find((option) => option.installable);
  const markdown = app.descriptionMarkdown ?? app.description ?? app.summary;
  const openLink = (event: { url: string }) => {
    try { const url = new URL(event.url); if (url.protocol === "http:" || url.protocol === "https:") void Linking.openURL(url.toString()); }
    catch (error) { console.error("Opening app description link failed", error); }
  };
  // Compose scrolls the page itself: an RN ScrollView around a full-height Host
  // re-laid-out and redrew the whole page on every frame.
  return <View style={{ flex: 1 }} onLayout={(event) => setContentWidth(event.nativeEvent.layout.width - 48)}>
    <Host style={{ flex: 1 }}><Column verticalArrangement={{ spacedBy: 14 }} modifiers={[fillMaxWidth(), verticalScroll(), padding(24, 20, 24, 24)]}>
    <Row verticalAlignment="center" horizontalArrangement={{ spacedBy: 10 }} modifiers={[fillMaxWidth()]}>
      <Button onClick={onBack}><Text>‹  Back</Text></Button>
      <Spacer modifiers={[weight(1)]} />
      <SourcePicker options={repoOptions} selectedRepository={selectedRepository} expanded={sourceMenuOpen} setExpanded={setSourceMenuOpen} onChoose={onChooseRepository} />
      <RemoveButton installed={installed} busy={busy} onRemove={onRemove} />
    </Row>
    <HorizontalDivider />
    {appBar}
    {appBarEdge(progress, percent)}
    {selectedRepositoryNote(selectedRepository?.note)}
    {progressPanel(progress, busy, canCancel, onCancel)}
    <Show when={Boolean(error)}><Text style={{ typography: "bodyMedium" }} color="#b3261e">{error}</Text></Show>
    <RatingStars app={app} installed={installed} onRate={onRate} />
    <TabBar tab={tab} setTab={setTab} />
    <Show when={tab === "details"}><Text style={{ typography: "titleMedium" }}>About this app</Text></Show>
    <Show when={tab === "permissions"}><PermissionList app={app} loading={loading} /></Show>
    <Show when={tab === "details"}>{tabDetails(app, markdown, colors, openLink, contentWidth)}</Show>
    <Show when={tab === "reviews"}>{reviewsContent}</Show>
    </Column></Host>
  </View>;
}
