using System.Text.RegularExpressions;

namespace Endgame.Application.Gateway;

/// <summary>
/// The routing table (ARCH-003, <i>Routing table shape</i>), bound from the <c>ModelGateway</c>
/// configuration section and validated when the host starts — an unknown model id, a missing reasoning
/// setting or an unclamped output limit stops the control plane rather than failing a live call.
/// </summary>
public sealed partial class ModelGatewayOptions
{
    public const string SectionName = "ModelGateway";

    public string BaseUrl { get; set; } = "https://openrouter.ai";

    /// <summary>Sent as OpenRouter's attribution headers. Never a person's details.</summary>
    public string AppTitle { get; set; } = "FrostAura Endgame";

    public string AppUrl { get; set; } = "https://endgame.frostaura.net";

    public int RequestTimeoutSeconds { get; set; } = 300;

    /// <summary>How long to keep asking for a generation record when a reply carried no cost figure.</summary>
    public int GenerationLookupSeconds { get; set; } = 20;

    /// <summary>The validated catalogue. A route may only name a model listed here.</summary>
    public Dictionary<string, ModelEntry> Models { get; set; } = new(StringComparer.Ordinal);

    /// <summary>Task type → route.</summary>
    public Dictionary<string, ModelRoute> Routes { get; set; } = new(StringComparer.Ordinal);

    [GeneratedRegex("^[a-z0-9][a-z0-9._-]*/[a-z0-9][a-z0-9._:-]*$", RegexOptions.CultureInvariant)]
    private static partial Regex ModelIdPattern();

    [GeneratedRegex("^[a-z][a-z0-9_.-]{0,59}$", RegexOptions.CultureInvariant)]
    private static partial Regex TaskTypePattern();

    public static readonly IReadOnlyList<string> ReasoningSettings = ["off", "minimal", "low", "medium", "high"];

    public static readonly IReadOnlyList<string> SortOrders = ["price", "throughput", "latency"];

    /// <summary>What a model may be given, as OpenRouter's <c>architecture.input_modalities</c> names it, of the kinds Endgame sends.</summary>
    public static readonly IReadOnlyList<string> Modalities = ["text", "image"];

    /// <summary>
    /// Whether a route takes images: when at least one model on it does. A call that carries an image is sent only to
    /// those models (<see cref="ModelsFor"/>), so a text-only fallback can never be the one to serve it.
    /// </summary>
    public bool AcceptsImages(ModelRoute route) => ImageModels(route).Count > 0;

    /// <summary>The route's models that read images, in the route's order (preferred first).</summary>
    public IReadOnlyList<string> ImageModels(ModelRoute route)
    {
        ArgumentNullException.ThrowIfNull(route);
        return route.Models.Where(m => Models.TryGetValue(m, out var model) && model.Accepts("image")).ToList();
    }

    /// <summary>
    /// The models one call may go to: every model on the route, or — for a call that carries an image — only those that
    /// read images, in the same order. Empty when the call carries an image and no model on the route reads one.
    /// </summary>
    public IReadOnlyList<string> ModelsFor(ModelRoute route, bool images)
    {
        ArgumentNullException.ThrowIfNull(route);
        return images ? ImageModels(route) : route.Models;
    }

    /// <summary>Whether the route for a task type takes images; false for a task type with no route.</summary>
    public bool AcceptsImages(string? taskType) => taskType is not null && Routes.TryGetValue(taskType, out var route) && AcceptsImages(route);

    /// <summary>Every rule a routing table must satisfy, as a list of faults. Empty when it is valid.</summary>
    public IReadOnlyList<string> Validate()
    {
        var faults = new List<string>();
        if (!Uri.TryCreate(BaseUrl, UriKind.Absolute, out _))
        {
            faults.Add("ModelGateway:BaseUrl is not an absolute address.");
        }

        foreach (var (id, model) in Models)
        {
            if (!ModelIdPattern().IsMatch(id))
            {
                faults.Add($"Model id '{id}' is not a valid OpenRouter id.");
            }

            if (model.MaxOutputTokens <= 0)
            {
                faults.Add($"Model '{id}' needs a positive MaxOutputTokens (its provider's limit).");
            }

            if (model.SupportedParameters.Count == 0)
            {
                faults.Add($"Model '{id}' must list its SupportedParameters (OpenRouter's supported_parameters): only those are ever sent.");
            }

            if ((model.InputModalities.Count > 0 && !model.InputModalities.Contains("text", StringComparer.Ordinal)) || model.InputModalities.Any(m => !Modalities.Contains(m, StringComparer.Ordinal)))
            {
                faults.Add($"Model '{id}': InputModalities lists what it accepts from {string.Join(", ", Modalities)}, and always text.");
            }
        }

        if (Routes.Count == 0)
        {
            faults.Add("ModelGateway:Routes is empty; every model call needs a route for its task type.");
        }

        foreach (var (taskType, route) in Routes)
        {
            var at = $"Route '{taskType}'";
            if (!TaskTypePattern().IsMatch(taskType))
            {
                faults.Add($"{at}: a task type is lower-case letters, digits, dots, hyphens and underscores.");
            }

            if (route.Models.Count == 0)
            {
                faults.Add($"{at} names no model.");
            }

            faults.AddRange(route.Models.Where(m => !Models.ContainsKey(m)).Select(m => $"{at} names '{m}', which is not in the validated catalogue."));
            if (route.Models.Count != route.Models.Distinct(StringComparer.Ordinal).Count())
            {
                faults.Add($"{at} names a model twice.");
            }

            if (route.MaxPromptPerMillionUsd <= 0 || route.MaxCompletionPerMillionUsd <= 0)
            {
                faults.Add($"{at} needs a positive price ceiling for prompt and completion tokens.");
            }

            if (route.MaxRequestUsd < 0)
            {
                faults.Add($"{at}: MaxRequestUsd cannot be negative.");
            }

            if (route.MaxTokens <= 0)
            {
                faults.Add($"{at} needs a positive MaxTokens: output is always clamped.");
            }

            if (route.MaxCallUsd <= 0)
            {
                faults.Add($"{at} needs a positive MaxCallUsd: the most one call may reserve.");
            }

            if (route.Reasoning is null || !ReasoningSettings.Contains(route.Reasoning))
            {
                faults.Add($"{at} must set Reasoning explicitly to one of {string.Join(", ", ReasoningSettings)}.");
            }

            if (!SortOrders.Contains(route.Sort))
            {
                faults.Add($"{at}: Sort must be one of {string.Join(", ", SortOrders)}.");
            }

            if (route.WebSearch is { } search
                && (search.MaxResults <= 0 || search.MaxUses <= 0 || search.FeePerResultUsd < 0 || search.PromptTokensPerResult <= 0 || string.IsNullOrWhiteSpace(search.Engine)))
            {
                faults.Add($"{at}: WebSearch needs an engine, positive MaxResults, MaxUses and PromptTokensPerResult, and a fee.");
            }
        }

        return faults;
    }
}

/// <summary>One validated model id, the most output any of its providers will produce, and the parameters it accepts.</summary>
public sealed class ModelEntry
{
    public int MaxOutputTokens { get; set; }

    public int ContextLength { get; set; }

    /// <summary>
    /// OpenRouter's <c>supported_parameters</c> for the model. The gateway sends an optional
    /// parameter (reasoning, temperature, tool choice, parallel tool calls, response format) only
    /// when every model the call may go to lists it: with <c>require_parameters</c> on, a parameter a model
    /// lacks makes the call fail (ARCH-006).
    /// </summary>
    public List<string> SupportedParameters { get; set; } = [];

    public bool Supports(string parameter) => SupportedParameters.Contains(parameter, StringComparer.Ordinal);

    /// <summary>
    /// OpenRouter's <c>architecture.input_modalities</c> for the model, of the kinds Endgame sends: <c>text</c>, and
    /// <c>image</c> only where every provider of it reads images. Left empty it is text only (the configuration binder adds
    /// to a list it is given, so the default is the empty list, read as <c>["text"]</c>).
    /// </summary>
    public List<string> InputModalities { get; set; } = [];

    public bool Accepts(string modality) => modality == "text" || InputModalities.Contains(modality, StringComparer.Ordinal);
}

public sealed class ModelRoute
{
    /// <summary>
    /// Ordered: the first is preferred; the rest are fallbacks within the same ceiling. A call carrying an image goes only to
    /// the ones that read images (<see cref="ModelGatewayOptions.ModelsFor"/>).
    /// </summary>
    public List<string> Models { get; set; } = [];

    /// <summary>The provider price ceiling sent as <c>provider.max_price</c>, in US$ per million tokens.</summary>
    public decimal MaxPromptPerMillionUsd { get; set; }

    public decimal MaxCompletionPerMillionUsd { get; set; }

    public decimal MaxRequestUsd { get; set; }

    public string Sort { get; set; } = "price";

    /// <summary><c>off</c>, or an effort: <c>minimal</c>, <c>low</c>, <c>medium</c>, <c>high</c>. Never left to a model's default.</summary>
    public string? Reasoning { get; set; }

    public int MaxTokens { get; set; }

    public bool ParallelToolCalls { get; set; }

    /// <summary>The most one call on this route may reserve, in US dollars, checked before sending.</summary>
    public decimal MaxCallUsd { get; set; }

    public WebSearchOptions? WebSearch { get; set; }
}

/// <summary>OpenRouter's server-side web search, offered on a route as a tool the model may call.</summary>
public sealed class WebSearchOptions
{
    public string Engine { get; set; } = "parallel";

    public int MaxResults { get; set; } = 3;

    public int MaxUses { get; set; } = 1;

    /// <summary>The engine's fee per result, in US dollars, reserved for every result the model may fetch.</summary>
    public decimal FeePerResultUsd { get; set; }

    /// <summary>How much each result may grow the prompt, reserved in prompt tokens.</summary>
    public int PromptTokensPerResult { get; set; } = 1500;
}

/// <summary>
/// How credits relate to money: priced at what the work costs (models and hosting) times one fixed
/// margin factor (spec, <i>What they pay for</i>). This class is the one place cost becomes credits.
/// </summary>
public sealed class CreditOptions
{
    public const string SectionName = "Credits";

    public decimal CreditsPerUsd { get; set; } = 100m;

    /// <summary>
    /// The margin as a factor on cost: 1.0 is no margin, 1.2 is twenty per cent. Configured as
    /// <c>Credits__Margin</c>. The default of 1.0 stands until the founder sets the margin (owed).
    /// </summary>
    public decimal Margin { get; set; } = 1m;

    /// <summary>How long a reservation for a call without a run stays held.</summary>
    public int ReservationMinutes { get; set; } = 15;

    /// <summary>A settlement or a hosting charge: what the work cost, in credits, to the micro-credit.</summary>
    public decimal ToCredits(decimal usd) => decimal.Round(usd * CreditsPerUsd * Margin, 6, MidpointRounding.AwayFromZero);

    /// <summary>A reservation: rounded up, so it is never below the cost it covers.</summary>
    public decimal ToCreditsCeiling(decimal usd) => Math.Ceiling(usd * CreditsPerUsd * Margin * 1_000_000m) / 1_000_000m;

    /// <summary>Faults that stop the host at start: a price that is not positive, or a margin below cost.</summary>
    public IReadOnlyList<string> Validate()
    {
        var faults = new List<string>();
        if (CreditsPerUsd <= 0)
        {
            faults.Add("Credits:CreditsPerUsd must be positive.");
        }

        if (Margin < 1m)
        {
            faults.Add("Credits:Margin is a factor on cost; 1.0 is no margin, and below 1.0 would sell work for less than it costs.");
        }

        if (ReservationMinutes <= 0)
        {
            faults.Add("Credits:ReservationMinutes must be positive.");
        }

        return faults;
    }
}
