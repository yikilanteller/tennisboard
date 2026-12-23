mod score;

use axum::{
    extract::{DefaultBodyLimit, State},
    http::{header, HeaderMap, StatusCode},
    response::Html,
    routing::{get, post},
    Json, Router,
};
use score::Score;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{io, net::SocketAddr, path::PathBuf, sync::Arc, time::{SystemTime, UNIX_EPOCH}};
use tokio::sync::Mutex;

#[derive(Clone, Serialize, Deserialize, Default)]
struct Event {
    names: [String; 2],
    title: String,
    court: String,
    logos: [String; 2],
}

#[derive(Clone, Default, Serialize, Deserialize)]
struct Board {
    event: Event,
    score: Score,
    history: Vec<Score>,
    deadline: u64,
    revision: u64,
    branding: u64,
    notice: Option<(String,u64)>,
}

#[derive(Deserialize)]
#[serde(tag="action", rename_all="snake_case")]
enum Action {
    Point { player: usize },
    Game { player: usize },
    Serve { player: usize },
    Undo,
    Timer { seconds: u64 },
    Flash { label: String },
    Edit { event: Event },
    New { event: Event, no_ad: bool, deciding_tb: bool, first: usize },
}

#[derive(Deserialize)]
struct Command {
    revision: u64,
    #[serde(flatten)]
    action: Action,
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs()
}

impl Board {
    fn configure(&mut self, event: Event) -> bool {
        if event.names.iter().any(|n| n.trim().is_empty() || n.chars().count()>40)
            || event.title.chars().count()>80 || event.court.chars().count()>24
            || event.logos.iter().any(|s| !s.is_empty() &&
                (!s.starts_with("data:image/png;base64,") || s.len()>450_000)) {
            return false;
        }
        self.event = event;
        self.branding += 1;
        true
    }

    fn apply(&mut self, action: Action) -> bool {
        let before = self.score.clone();
        match action {
            Action::New { event, no_ad, deciding_tb, first } if first < 2 => {
                if !self.configure(event) { return false; }
                self.history.clear();
                self.score = Score { no_ad, deciding_tb, server:first, ..Default::default() };
                self.deadline = 0;
                self.notice = None;
                return true;
            }
            Action::Edit {event} => return self.configure(event),
            Action::Timer {seconds} if [0,25,60,90,120].contains(&seconds) => {
                self.deadline = now()+seconds;
                return true;
            }
            Action::Flash {label} if label=="set" || label=="match" => {
                self.notice = Some((label,now()+4));
                return true;
            }
            Action::Undo => {
                let Some(previous) = self.history.pop() else { return false; };
                self.score = previous;
                self.notice = None;
                self.deadline = 0;
                return true;
            }
            Action::Serve {player} if player<2 && !self.score.over() => self.score.server=player,
            Action::Point {player} if player<2 => { self.score.point(player); }
            Action::Game {player} if player<2 => { self.score.game(player); }
            _ => return false,
        }
        if before == self.score { return false; }
        if self.history.len() >= 512 { self.history.remove(0); }
        self.history.push(before);
        self.notice = None;
        self.deadline = 0;
        true
    }

    fn view(&self) -> Value {
        let time = now();
        let alert = self.notice.as_ref().filter(|(_,end)| *end>time)
            .map(|(s,_)| s.as_str()).unwrap_or_else(|| self.score.alert());
        json!({
            "revision":self.revision, "branding":self.branding, "score":self.score,
            "names":self.event.names, "title":self.event.title, "court":self.event.court,
            "undo":!self.history.is_empty(), "alert":alert, "labels":self.score.labels(),
            "target":self.score.target(), "remaining":self.deadline.saturating_sub(time)
        })
    }
}

struct App {
    board: Mutex<Board>,
    file: PathBuf,
    key: String,
    links: Vec<Value>,
}
type Shared = Arc<App>;

fn authorize(app: &App, headers: &HeaderMap) -> Result<(),StatusCode> {
    if headers.get("x-referee").and_then(|v| v.to_str().ok()) != Some(app.key.as_str()) {
        return Err(StatusCode::FORBIDDEN);
    }
    Ok(())
}

async fn command(State(app): State<Shared>, headers: HeaderMap, Json(cmd): Json<Command>)
    -> Result<Json<Value>,StatusCode> {
    authorize(&app,&headers)?;
    let mut current = app.board.lock().await;
    if cmd.revision != current.revision { return Err(StatusCode::CONFLICT); }
    let mut candidate = current.clone();
    if !candidate.apply(cmd.action) { return Err(StatusCode::UNPROCESSABLE_ENTITY); }
    candidate.revision += 1;
    let path = app.file.clone();
    let saved = tokio::task::spawn_blocking(move || -> io::Result<Board> {
        let mut tmp = tempfile::NamedTempFile::new_in(path.parent().unwrap())?;
        serde_json::to_writer(tmp.as_file_mut(), &candidate)?;
        tmp.as_file().sync_all()?;
        tmp.persist(path).map_err(|e| e.error)?;
        Ok(candidate)
    }).await.map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
      .map_err(|e| { eprintln!("{e}"); StatusCode::INTERNAL_SERVER_ERROR })?;
    *current = saved;
    Ok(Json(current.view()))
}

async fn panel(State(app): State<Shared>, headers: HeaderMap) -> Result<Json<Value>, StatusCode> {
    authorize(&app,&headers)?;
    Ok(Json(json!(app.links)))
}

async fn state(State(app): State<Shared>) -> Json<Value> {
    Json(app.board.lock().await.view())
}

async fn logos(State(app): State<Shared>) -> Json<[String;2]> {
    Json(app.board.lock().await.event.logos.clone())
}

fn pairing(url: String) -> Value {
    let qr = qrcode::QrCode::new(url.as_bytes()).expect("QR")
        .render::<qrcode::render::svg::Color>().min_dimensions(220,220).build();
    json!({"url":url,"qr":qr})
}

#[tokio::main]
async fn main() -> io::Result<()> {
    let testing = std::env::var_os("TENNISBOARD_TEST").is_some();
    let ip = if testing { [127,0,0,1] } else { [0,0,0,0] };
    let listener = tokio::net::TcpListener::bind(SocketAddr::from((ip,3030))).await?;
    let dir = std::env::var_os("LOCALAPPDATA").map(PathBuf::from)
        .unwrap_or(std::env::current_dir()?).join("Tennisboard");
    std::fs::create_dir_all(&dir)?;
    let file = dir.join("match.json");
    println!("{}",file.display());
    let board = match std::fs::read(&file) {
        Ok(data) => serde_json::from_slice::<Board>(&data)?,
        Err(e) if e.kind()==io::ErrorKind::NotFound => Board {
            event: Event { title:"Kort Finalleri".into(), court:"Kort 1".into(),
                names:["Oyuncu 1".into(),"Oyuncu 2".into()], ..Default::default() },
            ..Default::default()
        },
        Err(e) => return Err(e),
    };
    let key = uuid::Uuid::new_v4().simple().to_string();
    let links = if_addrs::get_if_addrs().unwrap_or_default().iter()
        .filter(|a| !a.is_loopback() && a.ip().is_ipv4())
        .map(|a| pairing(format!("http://{}:3030/#{key}",a.ip()))).collect();
    let home = format!("http://127.0.0.1:3030/#{key}");
    let app = Arc::new(App { board:Mutex::new(board), key, links, file });
    let router = Router::new()
        .route("/", get(|| async { Html(include_str!("../web/index.html")) }))
        .route("/app.js", get(|| async { ([(header::CONTENT_TYPE,"text/javascript; charset=utf-8")],include_str!("../web/app.js")) }))
        .route("/style.css", get(|| async { ([(header::CONTENT_TYPE,"text/css")],include_str!("../web/style.css")) }))
        .route("/state", get(state)).route("/logos",get(logos))
        .route("/panel",get(panel)).route("/command",post(command))
        .layer(DefaultBodyLimit::max(1_000_000)).with_state(app);
    println!("Hakem / Referee: {home}\nSeyirci / Audience: http://127.0.0.1:3030/");
    if !testing { let _ = webbrowser::open(&home); }
    axum::serve(listener,router).await
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn undo_survives_restart() {
        let mut b=Board::default();
        b.score.games=[5,1];
        b.score.sets=[1,0];
        b.score.points=[3,0];
        let prev=b.score.clone();
        assert!(b.apply(Action::Point{player:0}));
        assert!(b.score.over());
        let mut restored:Board=serde_json::from_value(json!(b)).unwrap();
        assert!(restored.apply(Action::Undo));
        assert_eq!(restored.score,prev);
        assert!(!restored.apply(Action::Point{player:2}));
    }
    #[tokio::test]
    async fn only_authorized_current_commands_change_the_file() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("match.json");
        let app = Arc::new(App {
            board: Mutex::new(Board::default()), file: file.clone(),
            key: "test".into(), links: vec![],
        });
        let request = || Json(serde_json::from_str::<Command>(
            r#"{"revision":0,"action":"point","player":1}"#
        ).unwrap());
        let mut headers = HeaderMap::new();
        let result = command(State(app.clone()),headers.clone(),request()).await;
        assert_eq!(result.unwrap_err(),StatusCode::FORBIDDEN);
        assert!(!file.exists());
        headers.insert("x-referee","test".parse().unwrap());
        let (a,b) = tokio::join!(
            command(State(app.clone()),headers.clone(),request()),
            command(State(app.clone()),headers.clone(),request())
        );
        assert_eq!(usize::from(a.is_ok()) + usize::from(b.is_ok()),1);
        assert_eq!(a.err().or(b.err()),Some(StatusCode::CONFLICT));
        let saved: Board = serde_json::from_slice(&std::fs::read(file).unwrap()).unwrap();
        assert_eq!(saved.score.points,[0,1]);
        assert_eq!(saved.revision,1);
    }
}
