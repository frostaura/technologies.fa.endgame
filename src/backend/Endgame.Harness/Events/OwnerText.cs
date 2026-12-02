namespace Endgame.Harness.Events;

/// <summary>
/// The normal-mode rule (CLAUDE.md rule 12, ARCH-004 <i>Run log</i>): what the owner reads names no file, path,
/// endpoint, code, key or piece of infrastructure. The check itself is <see cref="Endgame.Domain.PlainWords"/>, which the
/// control plane also applies when it reads an older run's words back.
/// </summary>
public static class OwnerText
{
    /// <summary>Every technical thing in <paramref name="text"/> a person reading normal mode should not see; empty when it is plain.</summary>
    public static IReadOnlyList<string> Technical(string? text) => Endgame.Domain.PlainWords.Technical(text);

    public static bool IsPlain(string? text) => Endgame.Domain.PlainWords.IsPlain(text);
}
