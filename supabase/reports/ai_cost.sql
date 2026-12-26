-- What the AI costs, per month and model. Reads only; run it in the Supabase SQL editor.
-- Update the numbers in "prices" and "settings" first. Prices: https://groq.com/pricing
-- An estimate: chat summaries and failed answers aren't recorded, pictures are counted at the text model's price,
-- and Groq's half price for cached input isn't taken off.
with settings as (select 1397.0 as naira_per_dollar), -- CBN official rate, 24 December 2026
prices(model, input_per_million, output_per_million) as ( -- US dollars, checked December 2026
  values ('openai/gpt-oss-120b', 0.15, 0.60), ('openai/gpt-oss-20b', 0.075, 0.30)
),
answers as (
  select date_trunc('month', u.created_at)::date as month, u.model, u.student_id,
         (u.input_tokens * p.input_per_million + u.output_tokens * p.output_per_million) / 1e6 as dollars
  from public.ai_usage_logs u left join prices p using (model)
)
select month, model, count(*) as answers, count(distinct student_id) as students,
       round(sum(dollars), 4) as dollars, -- empty: this model has no price above
       round(sum(dollars) * naira_per_dollar, 2) as naira,
       round(avg(dollars) * naira_per_dollar, 2) as naira_per_answer,
       round(max(dollars) * naira_per_dollar, 2) as naira_dearest_answer
from answers cross join settings
group by month, model, naira_per_dollar
order by month, model;
