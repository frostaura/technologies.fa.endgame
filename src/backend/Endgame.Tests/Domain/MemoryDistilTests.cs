using Endgame.Domain.Workforce;
using Endgame.Infrastructure.Persistence.Records;
using Endgame.Infrastructure.Work;

namespace Endgame.Tests.Domain;

/// <summary>
/// What an employee or the platform writes into a memory is distilled to what a person would write, and a lesson
/// learned again is counted on the entry it repeats (real-stack review 5, #1 — Theo's memory read like a log file:
/// titles cut mid-word, file names, shell commands and backticks, four near-identical "Sent back" lessons in a row).
/// </summary>
public sealed class MemoryDistilTests
{
    // Theo's entries, word for word as the Runner wrote them.
    private const string SentBackTitle = "Sent back: The home page shows a line ab ... [862 characters cut] ... e loaded. Update `docs/app.md` list-every-book feature row to mention the count.";
    private const string SentBackGetPost = "Requirement r2 (\"as a line above the list\") is marked met, but its evidence names no call_app call that was made (calls made: GET api/books, POST api/books).";
    private const string SentBackPostGet = "Requirement r2 (\"as a line above the list\") is marked met, but its evidence names no call_app call that was made (calls made: POST api/books, GET api/books).";

    [Fact]
    public void A_title_cut_by_the_harness_keeps_only_the_whole_words_before_the_cut()
    {
        var (title, _) = MemoryText.Distil(SentBackTitle, SentBackGetPost);
        Assert.Equal("Sent back: The home page shows a line…", title);
        Assert.DoesNotContain("ab", title.Split(' '));
        Assert.DoesNotContain("characters cut", title, StringComparison.Ordinal);
    }

    [Fact]
    public void A_body_loses_its_code_asides_and_identifiers_and_keeps_its_sentence()
    {
        var (_, body) = MemoryText.Distil(SentBackTitle, SentBackGetPost);
        Assert.Equal("Requirement r2 (\"as a line above the list\") is marked met, but its evidence names no call app call that was made.", body);
        Assert.DoesNotContain("api/books", body, StringComparison.Ordinal);
        Assert.DoesNotContain("_", body, StringComparison.Ordinal);
    }

    [Fact]
    public void Shell_commands_placeholders_and_file_names_are_said_in_words()
    {
        var (title, body) = MemoryText.Distil(
            "PROGRESS.md accumulates truncated bullets",
            "PROGRESS.md keeps accumulating truncated bullets under \"## Next\" from summarised sessions. When touched, rewrite that tail (head -n <last good line> then append) into a clean \"Verification\" section rather than editing around the artifacts. Then run `npm test` again.");
        Assert.Equal("The progress notes accumulates truncated bullets", title);
        Assert.Equal("The progress notes keeps accumulating truncated bullets under \"Next\" from summarised sessions. When touched, rewrite that tail into a clean \"Verification\" section rather than editing around the artifacts.", body);
        Assert.DoesNotContain("head -n", body, StringComparison.Ordinal);
        Assert.DoesNotContain("<", body, StringComparison.Ordinal);
        Assert.DoesNotContain("`", body, StringComparison.Ordinal);
    }

    [Fact]
    public void Words_in_code_ticks_that_are_words_stay()
    {
        var (_, body) = MemoryText.Distil("Naming", "Call the screen `Bookings` everywhere.");
        Assert.Equal("Call the screen Bookings everywhere.", body);
    }

    [Fact]
    public void A_long_title_is_cut_between_words_never_inside_one()
    {
        var (title, _) = MemoryText.Distil(string.Join(' ', Enumerable.Repeat("reading", 30)), "A body.");
        Assert.True(title.Length <= MemoryText.TitleRoom);
        Assert.EndsWith("reading…", title, StringComparison.Ordinal);
    }

    [Fact]
    public void A_body_keeps_at_most_two_sentences()
    {
        var (_, body) = MemoryText.Distil("Courts", "One. Two. Three. Four.");
        Assert.Equal("One. Two.", body);
    }

    [Fact]
    public void Plain_words_are_kept_as_they_are()
    {
        var (title, body) = MemoryText.Distil("Bookings are in minutes", "Courts are sold by playing minutes, never credits.");
        Assert.Equal("Bookings are in minutes", title);
        Assert.Equal("Courts are sold by playing minutes, never credits.", body);
    }

    [Fact]
    public void A_slash_between_two_words_is_not_a_path() =>
        Assert.Equal("Ask the owner and/or the builder.", MemoryText.Distil("Who", "Ask the owner and/or the builder.").Body);

    [Fact]
    public void The_same_lesson_in_another_order_is_the_same()
    {
        var a = MemoryText.Distil(SentBackTitle, SentBackGetPost);
        var b = MemoryText.Distil(SentBackTitle, SentBackPostGet);
        Assert.True(MemoryText.Same(a.Title, a.Body, b.Title, b.Body));
    }

    [Fact]
    public void Different_lessons_are_not_the_same() =>
        Assert.False(MemoryText.Same("Sent back: the list", "The count line was missing above the list.", "Sent back: the sign-in", "The sign-in page did not keep the address it came from."));

    [Fact]
    public void A_repeat_is_found_among_entries_kept_before_distilling_of_the_same_kind_and_place()
    {
        var project = Guid.NewGuid();
        var old = new EmployeeMemoryRecord { Id = Guid.NewGuid(), Kind = MemoryKinds.Lesson, ProjectId = project, Title = SentBackTitle, Body = SentBackGetPost };
        var other = new EmployeeMemoryRecord { Id = Guid.NewGuid(), Kind = MemoryKinds.Lesson, ProjectId = project, Title = "Seed data", Body = "Seed three books before the check." };
        var (title, body) = MemoryText.Distil(SentBackTitle, SentBackPostGet);

        Assert.Same(old, MemoryService.Repeats([other, old], MemoryKinds.Lesson, null, project, null, title, body));
        // Another kind, or another place, is never the same entry.
        Assert.Null(MemoryService.Repeats([old], MemoryKinds.Fact, null, project, null, title, body));
        Assert.Null(MemoryService.Repeats([old], MemoryKinds.Lesson, null, Guid.NewGuid(), null, title, body));
    }

    [Fact]
    public void An_entry_is_served_with_how_many_times_it_was_learned()
    {
        var row = new EmployeeMemoryRecord { Id = Guid.NewGuid(), Kind = MemoryKinds.Lesson, Title = "t", Body = "b", Times = 4 };
        Assert.Equal(4, MemoryService.View(row, "frostaura").Times);
    }

    // Theo's four entries as the real stack served them (real-stack review 6, #10 — engineering text in Normal mode).
    private const string WorkspaceTitle = "Recreated workspace may already contain the feature";
    private const string WorkspaceBody = "When the workspace is recreated from the last commit after a send-back, the feature (and its repair commits) may already be at HEAD: check git log and the files before rebuilding.";
    private const string SentBackCut = "Sent back: The home page shows a line…";
    private const string SentBackBody = "Requirement r2 (\"as a line above the list\") is marked met, but its evidence names no call app call that was made.";
    private const string ProgressTitle = "The progress notes accumulates truncated bullets";
    private const string ProgressBody = "The progress notes keeps accumulating truncated bullets under \"Next\" from summarised sessions.";
    private const string ProvingTitle = "Proving a front-end-only change in the running app";
    private const string ProvingBody = "For a UI-only plan item, the running-app proof that lands is two throwaway drivers, both removed before the commit: an xUnit test using EndgameAppFactory + CreateClientFor(\"ada@example.test\") that drives every API part and writes its report to /tmp, and a temporary Vitest file that mounts the real page over the exact running data.";

    [Theory]
    [InlineData(WorkspaceTitle, WorkspaceBody, "Check what is already done before redoing work that was sent back")]
    [InlineData(SentBackCut, SentBackBody, "Show proof that each requirement is met before marking it done")]
    [InlineData(ProgressTitle, ProgressBody, "The progress notes accumulates truncated bullets")]
    [InlineData(ProvingTitle, ProvingBody, "Prove a change works in the running app before calling it done")]
    public void A_gist_is_one_plain_line_with_no_engineering_in_it(string title, string body, string gist)
    {
        var said = MemoryText.Gist(title, body);
        Assert.Equal(gist, said);
        Assert.True(said.Length <= MemoryText.GistRoom);
        foreach (var word in new[] { "HEAD", "git", "xUnit", "Vitest", "/tmp", "EndgameAppFactory", "CreateClientFor", "r2", "commit", "workspace", "UI" })
        {
            Assert.DoesNotContain(word, said.Split(' ', ':', '.', ','), StringComparer.Ordinal);
        }
    }

    [Fact]
    public void A_plain_entry_is_its_own_gist() =>
        Assert.Equal("Bookings are in minutes", MemoryText.Gist("Bookings are in minutes", "Courts are sold by playing minutes, never credits."));

    [Fact]
    public void A_cut_title_gives_way_to_a_plain_body() =>
        Assert.Equal("The count line was missing above the list", MemoryText.Gist(SentBackCut, "The count line was missing above the list."));

    [Fact]
    public void A_note_with_nothing_plain_and_no_known_subject_says_what_kind_of_note_it_is() =>
        Assert.Equal("A technical note on how the work is done here", MemoryText.Gist("Use AsNoTracking", "Call AsNoTracking() on every read-only query."));

    [Fact]
    public void Head_in_a_sentence_is_a_word_not_the_branch() =>
        Assert.Equal("The head of the club signs off each trip", MemoryText.Gist("The head of the club signs off each trip", "Ask them first."));

    [Fact]
    public void An_entry_stored_before_the_gist_is_served_with_one_worked_out_on_read()
    {
        var row = new EmployeeMemoryRecord { Id = Guid.NewGuid(), Kind = MemoryKinds.Lesson, Title = WorkspaceTitle, Body = WorkspaceBody, Gist = null };
        var view = MemoryService.View(row, "frostaura");
        Assert.Equal("Check what is already done before redoing work that was sent back", view.Gist);
        // The note as written stays whole for Technical mode.
        Assert.Equal(WorkspaceBody, view.Body);
    }

    [Fact]
    public void A_stored_gist_is_served_as_stored()
    {
        var row = new EmployeeMemoryRecord { Id = Guid.NewGuid(), Kind = MemoryKinds.Fact, Title = "t", Body = "b", Gist = "Courts are sold in minutes" };
        Assert.Equal("Courts are sold in minutes", MemoryService.View(row, "frostaura").Gist);
    }
}
