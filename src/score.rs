use serde::{Deserialize, Serialize};

#[derive(Clone, Default, Debug, Serialize, Deserialize, PartialEq)]
pub struct Score {
    pub sets: [u8; 2],
    pub games: [u8; 2],
    pub points: [u32; 2],
    pub finished: Vec<[u32; 2]>,
    pub server: usize,
    pub no_ad: bool,
    pub deciding_tb: bool,
}

impl Score {
    pub fn target(&self) -> u32 {
        if self.deciding_tb && self.sets == [1, 1] {
            10
        } else if self.games == [6, 6] {
            7
        } else {
            0
        }
    }

    pub fn over(&self) -> bool {
        self.sets.contains(&2)
    }

    pub fn labels(&self) -> [String; 2] {
        if self.target() > 0 {
            self.points.map(|n| n.to_string())
        } else {
            self.points.map(|n| ["0","15","30","40","AD"][n as usize].to_owned())
        }
    }

    fn set(&mut self, i: usize, result: [u32; 2]) {
        self.finished.push(result);
        self.sets[i] += 1;
        self.games = [0; 2];
        self.points = [0; 2];
    }

    pub fn game(&mut self, i: usize) -> bool {
        if self.over() || self.target() > 0 { return false; }
        self.points = [0; 2];
        self.server ^= 1;
        self.games[i] += 1;
        if self.games[i] >= 6 && self.games[i] >= self.games[1-i] + 2 {
            self.set(i, self.games.map(u32::from));
        }
        true
    }

    pub fn point(&mut self, i: usize) -> bool {
        if self.over() { return false; }
        let target = self.target();
        let j = 1-i;
        self.points[i] += 1;
        let p = self.points[i];
        let q = self.points[j];
        if target > 0 {
            let played = p + q;
            if p >= target && p >= q + 2 {
                // Server before final point has changed floor(played/2) times.
                self.server ^= 1 ^ ((played / 2) as usize % 2);
                self.games[i] += 1;
                self.set(i, if target == 10 { self.points } else { self.games.map(u32::from) });
            } else if played % 2 == 1 {
                self.server ^= 1;
            }
        } else if p >= 4 && (self.no_ad || p >= q+2) {
            self.game(i);
        } else if p == 4 && q == 4 {
            self.points = [3,3];
        }
        true
    }

    pub fn alert(&self) -> &'static str {
        if self.over() { return "end"; }
        let mut event = "";
        for i in 0..2 {
            let mut next = self.clone();
            next.point(i);
            if next.over() { return "match"; }
            if next.sets != self.sets { event = "set"; }
        }
        if event.is_empty() && self.no_ad && self.points == [3,3] && self.target()==0 {
            return "decider";
        }
        event
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn deuce_and_decider() {
        for no_ad in [true,false] {
            let mut s = Score { no_ad, points:[3,3], ..Default::default() };
            s.point(0);
            if !no_ad {
                assert_eq!(s.labels()[0], "AD");
                s.point(1);
                assert_eq!(s.points, [3,3]);
                s.point(0);
                s.point(0);
            }
            assert_eq!((s.games,s.server), ([1,0],1));
        }
    }

    #[test]
    fn service_rotation_and_extended_break() {
        let mut s = Score { games:[6,6], ..Default::default() };
        for n in 0..12 {
            s.point(n%2);
            assert_eq!(s.server, (n/2+1)%2);
        }
        s.point(1);
        assert_eq!(s.alert(),"set");
        s.point(1);
        assert_eq!(s.finished, vec![[6,7]]);
        assert_eq!(s.server,1);
    }

    #[test]
    fn deciding_break_and_lock() {
        let mut s = Score { deciding_tb:true, ..Default::default() };
        for i in 0..2 { for _ in 0..6 { s.game(i); } }
        assert_eq!(s.target(),10);
        for _ in 0..9 { s.point(0); }
        assert_eq!(s.alert(),"match");
        s.point(0);
        assert!(!s.point(1));
        assert_eq!(s.finished[2], [10,0]);
    }

    #[test]
    fn must_win_by_two() {
        let mut s = Score { games:[5,5], ..Default::default() };
        s.game(1);
        assert_eq!(s.sets,[0,0]);
        s.game(1);
        assert_eq!(s.finished,vec![[5,7]]);
    }
}
