# PROMPT_BUBBLE_UI.md — frontend redesign spec (team, 29.11. morning), verbatim. Implemented in src/recon/ui/ (see HANDOFF §6).

SYSTEM PROMPT — ReCon Frontend Redesign: Playable Bubble Tree
0. Context
You are working on ReCon, a strategic decision simulation product for leadership teams.
The current backend, simulation logic and state model already contain much of the required intelligence: decision structure, state transitions, analyst insights, threats, supporting data, leadership knowledge context, branching exploration logic.
However, the current frontend does not make this understandable. Right now the product still feels too much like a dashboard or report view, even though the intended experience should feel more like a simple, playable strategic exploration tool.
This iteration is not a backend rewrite. This iteration is primarily a frontend redesign.
The goal is to preserve the current backend and logic as much as possible, while redesigning the interface so that: a non-technical user immediately understands what the product does, the main interaction becomes visually intuitive, the decision tree becomes the central playable experience, AI analysis and threats are easy to discover, leadership blind spots / missing understanding become clearly visible.

1. Main goal
Create a minimalist desktop UI for ReCon that feels visually simple, clear and "playable". Do not build mobile views or responsive mobile layouts in this iteration. Do not add features unless their value to strategic decision-making is clear. Keep the implementation lightweight.
The main interaction should be: exploring strategy through a visual decision tree made of floating bubble-like nodes. This tree should be the heart of the experience.

2. Non-goals
Do not spend this iteration on: rewriting the simulation engine, redesigning the state model, large backend architecture changes, heavy graphics systems, expensive animation systems, complex physics simulations, token-heavy live AI integrations, unnecessary new product features.
Do not replace the backend unless absolutely necessary. Do not turn the UI into another KPI dashboard. Do not overload the center of the screen with dense metric panels.

3. Design direction: bubble / cloud metaphor
The new frontend should use a floating bubble / cloud visual metaphor, inspired by floating soap bubbles, soft cloud clusters, organic bubble groups on a dark background. The implementation does not need to be photorealistic. The goal is not visual spectacle for its own sake. The goal is to make the interface easier to understand, lighter to approach, more playful, more memorable, more visually differentiated.
Core visual principles: dark background; floating bubble-like interactive objects; soft glow / subtle transparency / layered depth; different bubble sizes to show hierarchy or importance; simple motion only if lightweight; clean, readable typography; avoid cluttered dashboard blocks.
Implementation can be done with normal React + CSS + SVG and light animation if needed. Do not introduce a heavy rendering or physics engine unless there is a very strong reason.

4. Product structure to preserve
Keep the current backend and logic as much as possible: existing branching logic, decision tree / node logic, analyst outputs, threats outputs, data outputs, state transitions, strategic decision handling, leadership knowledge logic, synthetic company data, mock AI flow. Use the current backend as the source of truth. This is mainly a presentation and interaction redesign.

5. Main UX principle
The interface should answer these questions almost immediately: What is the strategic question? Where am I in the exploration? What can I click? What decision is currently active? What has already been explored? What threats should I know? What does the AI analyst think matters? What might leadership still be missing? The UI should make this obvious without requiring the user to read a long explanation.

6. Layout requirements
A. Center — the playable exploration space: the visual decision tree, presented as floating bubble-like nodes; the main game / exploration space.
B. Left side — Threats cloud: a dedicated interactive bubble or cloud panel for threats and risks; when opened it reveals the current threats relevant to the selected context; accessible but not dominating.
C. Right side — AI Analysis cloud: analyst reasoning and strategic insights, clearly AI-assisted. Below this, an Ask AI text input / interaction area (a lightweight mock or limited interaction is sufficient).
D. Top area: the main strategic question, the current company / context, essential current status information only. Supporting data should be expandable, not always visible.

7. The decision tree must become the playable interface
Not a sidebar history or a nested list. Nodes directly clickable, floating bubbles / clouds, current active node clearly highlighted, relationships visually understandable, previously explored paths remain visible, structure understood quickly.
The goal is not to force the user to constantly choose between abstract "world states". The tree should represent where a decision led, what branch is active, what has already been explored, what could be explored next.
Hover or click on a bubble should reveal: short description, why it matters, what changed, what can be done next (tooltip, small popup, side panel or inspector update — the cleanest lightweight solution).

8. Bubble semantics
Possible categories: current node / current state, explored decision path, available next decisions, threat bubble, AI analysis bubble, supporting information bubble. Visual variation (size, opacity, glow, shape, clustering) can express importance, uncertainty, relevance, explored vs unexplored, selected vs background. Keep the visual language simple enough for a non-technical person.

9. Leadership blind spots / unknowns must be clearly visible
Show not only what may happen but what leadership may not yet understand, which assumptions may be too confident, which topics are underexplored, what deserves attention next. Distinguish already considered issues, assumptions, underexplored issues, new insights, potential blind spots. Example intent: "leadership has already thought a lot about competitor retaliation", "leadership has not sufficiently explored internal execution risks", "this branch reveals an internal tension they may be underestimating". This is a core differentiator.

10. AI Analysis cloud
Clearly AI-supported; what matters most now; what leadership should pay attention to; what might be missing from leadership's current understanding. Concise, not a dense report. Below it an Ask AI space (text field, simple predefined prompts, limited responses using current logic, or a placeholder).

11. Threats cloud
A clean way to inspect the most relevant current threats (e.g. competitor retaliation, incentive conflict, legal barriers, funding strain, staffing bottlenecks, local market trust issues), part of the same exploration universe, not a separate reporting module.

12. Data visibility
Data is supporting material: accessible, useful, compact, secondary — in expandable drawers, bubbles, side panels or tabs, never dense KPI blocks in the centre.

13. Performance and implementation constraints
Prefer existing React architecture, CSS animations, SVG lines / overlays, simple layout composition, lightweight transitions, reuse of existing state. Avoid heavy canvas systems, force-directed engines, physics, unnecessary abstraction layers and large rendering dependencies.

14. Desktop-first only.

15. Implementation priorities
1 playable bubble tree in the centre; 2 remove dashboard dominance; 3 Threats and AI Analysis visible and easy to inspect; 4 leadership blind spots visible; 5 lightweight Ask AI under the analysis; 6 cohesive visual polish.

16. Acceptance criteria
A non-technical person quickly understands the interface; the centre is the main playable space; the tree is not a sidebar history; bubbles feel intuitive; Threats accessible from the left cloud; AI analysis from the right cloud; Ask AI visible beneath it; detailed data accessible but not dominant; blind spots / unknowns / underexplored issues clearly communicated; backend and logic preserved; lightweight; feels like a strategic exploration tool, not a dashboard.

17. Final instruction
Do not overcomplicate this. Turn ReCon into a product people can instantly understand: simple, playable, visual, elegant, strategically meaningful. The user should feel "I can explore this", not "I need to study this dashboard".
